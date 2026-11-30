package com.parkpredict.api.availability;

import com.parkpredict.api.observability.ExternalCallMetrics;
import java.net.URI;
import java.net.URLEncoder;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.function.BiFunction;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static com.parkpredict.api.availability.AvailabilityResponse.Issue.*;
import static com.parkpredict.api.availability.SeoulRow.integer;
import static com.parkpredict.api.availability.SeoulRow.text;

@Component
class TsParkingSource {
    private static final String BASE = "https://apis.data.go.kr/B553881/Parking_v1/";
    static final int PAGE = 5000;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper json;
    private final String key;
    private final ExternalCallMetrics metrics;

    TsParkingSource(ObjectMapper json, @Value("${TS_PARKING_SERVICE_KEY:}") String dedicated,
                    @Value("${PUBLIC_DATA_SERVICE_KEY:}") String portal, ExternalCallMetrics metrics) {
        this.json = json;
        this.metrics = metrics;
        var value = dedicated.isBlank() ? portal.strip() : dedicated.strip();
        String encoded = "";
        if (value.matches("[a-zA-Z0-9+/%=_-]{1,256}")) {
            try {
                encoded = URLEncoder.encode(URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8), StandardCharsets.UTF_8);
            } catch (IllegalArgumentException ignored) {
                // 형식이 잘못된 키를 요청에 사용하지 않는다.
            }
        }
        this.key = encoded;
    }

    SeoulRow.Snapshot realtime(Duration budget) {
        var reports = read("PrkRealtimeInfo", "", PAGE, 50_000, budget, TsParkingSource::live);
        if (reports.isEmpty()) throw new SeoulParkingSource.Failure(INCOMPLETE_SNAPSHOT);
        return new SeoulRow.Snapshot(Instant.now(), Map.of(), null, reports);
    }

    Map<String, Live> regionalReports(String district) {
        return read("PrkRealtimeInfo", district, PAGE, 50_000, Duration.ofMinutes(2), TsParkingSource::live);
    }

    Map<String, Facility> facilities(String district) {
        if (!district.matches("[0-9]{5}")) throw new IllegalArgumentException("Invalid district");
        return read("PrkSttusInfo", district, PAGE, 100_000, Duration.ofMinutes(2), node ->
            new Facility(text(node, "prk_plce_nm"), text(node, "prk_plce_adres"), text(node, "prk_plce_adres_sido"),
                text(node, "prk_plce_adres_sigungu"), text(node, "prk_manage_agent_nm"), integer(node, "prk_cmprt_co")));
    }

    private <T> Map<String, T> read(String operation, String district, int size, int limit, Duration budget, Function<JsonNode,T> map) {
        long deadline = System.nanoTime() + budget.toNanos();
        return collect(operation, size, limit, (page, count) -> request(operation, district, page, count, deadline), map);
    }

    static <T> Map<String, T> collect(String operation, int size, int limit,
                                     BiFunction<Integer, Integer, JsonNode> pages, Function<JsonNode,T> map) {
        Integer expected = null;
        var rows = new LinkedHashMap<String,T>();
        for (int page = 1; ; page++) {
            var body = pages.apply(page, size);
            var total = integer(body, "totalCount");
            var returnedPage = integer(body, "pageNo");
            var pageSize = integer(body, "numOfRows");
            if (total == null || total < 0 || total > limit || returnedPage == null || returnedPage != page
                || pageSize == null || pageSize <= 0 || pageSize > size || expected != null && !expected.equals(total)) {
                throw new SeoulParkingSource.Failure(INCOMPLETE_SNAPSHOT);
            }
            expected = total;
            var items = body.path(operation);
            if (!items.isArray() || items.size() != Math.min(pageSize, total - rows.size())) {
                throw new SeoulParkingSource.Failure(INCOMPLETE_SNAPSHOT);
            }
            for (var item : items) {
                var id = text(item, "prk_center_id");
                if (!id.matches("[0-9A-Za-z-]{1,64}") || rows.putIfAbsent(id, map.apply(item)) != null) {
                    throw new SeoulParkingSource.Failure(INCOMPLETE_SNAPSHOT);
                }
            }
            if (rows.size() == total) return Map.copyOf(rows);
            size = pageSize;
        }
    }

    private JsonNode request(String operation, String district, int page, int size, long deadline) {
        if (key.isEmpty()) throw new SeoulParkingSource.Failure(SOURCE_UNCONFIGURED);
        long left = deadline - System.nanoTime();
        if (left <= 0) throw new SeoulParkingSource.Failure(SOURCE_TIMEOUT);
        var url = URI.create(BASE + operation + "_v1?format=2&pageNo=" + page + "&numOfRows=" + size
            + (district.isEmpty() ? "" : "&sigunguCd=" + district) + "&serviceKey=" + key);
        long timeout = Math.min(left, Duration.ofSeconds(8).toNanos());
        var kind = operation.equals("PrkRealtimeInfo") ? ExternalCallMetrics.Operation.TS_REALTIME : ExternalCallMetrics.Operation.TS_FACILITIES;
        return metrics.attempt(kind, () -> fetch(url, timeout));
    }

    private JsonNode fetch(URI url, long timeout) {
        var future = client.sendAsync(HttpRequest.newBuilder(url).timeout(Duration.ofNanos(timeout)).GET().build(),
            HttpResponse.BodyHandlers.ofByteArray());
        try {
            var reply = future.get(timeout, TimeUnit.NANOSECONDS);
            if (reply.statusCode() == 401 || reply.statusCode() == 403) throw new SeoulParkingSource.Failure(SOURCE_AUTH);
            if (reply.statusCode() == 429) throw new SeoulParkingSource.Failure(SOURCE_LIMIT);
            if (reply.statusCode() != 200) throw new SeoulParkingSource.Failure(SOURCE_HTTP);
            if (reply.body().length > 8_000_000) throw new SeoulParkingSource.Failure(SOURCE_RESPONSE);
            return response(json, reply.body());
        } catch (TimeoutException failure) {
            future.cancel(true);
            throw new SeoulParkingSource.Failure(SOURCE_TIMEOUT);
        } catch (ExecutionException failure) {
            throw new SeoulParkingSource.Failure(failure.getCause() instanceof java.net.http.HttpTimeoutException
                ? SOURCE_TIMEOUT : SOURCE_HTTP);
        } catch (InterruptedException interrupted) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new SeoulParkingSource.Failure(SOURCE_TIMEOUT);
        }
    }

    static JsonNode response(ObjectMapper json, byte[] data) {
        JsonNode body;
        try {
            body = json.readTree(data);
        } catch (RuntimeException invalid) {
            throw new SeoulParkingSource.Failure(SOURCE_RESPONSE);
        }
        if (body == null || !body.isObject()) throw new SeoulParkingSource.Failure(SOURCE_RESPONSE);
        switch (text(body, "resultCode")) {
            case "0", "00" -> { return body; }
            case "20", "21", "30", "31", "32" -> throw new SeoulParkingSource.Failure(SOURCE_AUTH);
            case "22" -> throw new SeoulParkingSource.Failure(SOURCE_LIMIT);
            default -> throw new SeoulParkingSource.Failure(SOURCE_RESPONSE);
        }
    }

    static Live live(JsonNode row) {
        return new Live(integer(row, "pkfc_ParkingLots_total"), integer(row, "pkfc_Available_ParkingLots_total"));
    }

    record Live(Integer total, Integer available) {
        boolean valid() {
            return total != null && total > 0 && available != null && available >= 0 && available <= total;
        }
    }

    record Facility(String name, String address, String region, String district, String ownership, Integer total) {}
}
