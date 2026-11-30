package com.parkpredict.api.availability;

import com.parkpredict.api.observability.ExternalCallMetrics;
import static com.parkpredict.api.availability.AvailabilityResponse.Issue.*;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
@EnableConfigurationProperties(AvailabilityPolicy.class)
class SeoulParkingSource {
    private static final int PAGE = 1000;
    private static final int MAX_ROWS = 4000;
    private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
    private final URI origin;
    private final String guideKey;
    private final String liveKey;
    private final ObjectMapper json;
    private final AvailabilityPolicy policy;
    private final HttpClient http;
    private final Clock clock;
    private final ExternalCallMetrics metrics;

    @Autowired
    SeoulParkingSource(@Value("${SEOUL_PARKING_HTTPS_ORIGIN:}") String origin,
                       @Value("${SEOUL_PARKING_INFO_API_KEY:}") String guideKey,
                       @Value("${SEOUL_PARKING_REALTIME_API_KEY:}") String liveKey,
                       ObjectMapper json, AvailabilityPolicy policy, ExternalCallMetrics metrics) {
        this(secureOrigin(origin), guideKey, liveKey, json, policy, Clock.systemUTC(), metrics);
    }

    SeoulParkingSource(URI origin, String guideKey, String liveKey, ObjectMapper json,
                       AvailabilityPolicy policy, Clock clock) {
        this(origin, guideKey, liveKey, json, policy, clock, ExternalCallMetrics.UNOBSERVED);
    }

    SeoulParkingSource(URI origin, String guideKey, String liveKey, ObjectMapper json,
                       AvailabilityPolicy policy, Clock clock, ExternalCallMetrics metrics) {
        this.origin = origin;
        this.guideKey = guideKey;
        this.liveKey = liveKey;
        this.json = json;
        this.policy = policy;
        this.clock = clock;
        this.metrics = metrics;
        http = HttpClient.newBuilder().connectTimeout(policy.requestTimeout()).followRedirects(HttpClient.Redirect.NEVER).build();
    }

    private static URI secureOrigin(String value) {
        try {
            var uri = URI.create(value.strip());
            if ("https".equals(uri.getScheme()) && "openapi.seoul.go.kr".equalsIgnoreCase(uri.getHost())
                && uri.getUserInfo() == null && uri.getQuery() == null && uri.getFragment() == null
                && (uri.getPath().isEmpty() || uri.getPath().equals("/"))) return uri;
        } catch (IllegalArgumentException ignored) {
            // 잘못된 설정과 키는 로그에 남기지 않는다.
        }
        return null;
    }

    SeoulRow.Snapshot realtime() {
        var rows = all("GetParkingInfo", liveKey, true);
        return new SeoulRow.Snapshot(clock.instant(), rows);
    }

    Map<String, SeoulRow> guide() {
        return all("GetParkInfo", guideKey, false);
    }

    @PreDestroy
    void close() { http.close(); }

    private Map<String, SeoulRow> all(String service, String key, boolean live) {
        if (origin == null || key == null || !key.matches("[A-Za-z0-9_-]{1,128}")) throw new Failure(SOURCE_UNCONFIGURED);
        long deadline = System.nanoTime() + policy.sourceBudget().toNanos();
        Map<String, SeoulRow> rows = new LinkedHashMap<>();
        int total = -1;
        for (int start = 1; total < 0 || start <= total; start += PAGE) {
            var end = total < 0 ? PAGE : Math.min(total, start + PAGE - 1);
            var uri = origin.resolve("/" + key + "/json/" + service + "/" + start + "/" + end + "/");
            var page = fetch(uri, service, deadline).path(service);
            var reported = SeoulRow.integer(page, "list_total_count");
            if (reported == null || reported < 1 || reported > MAX_ROWS || (total >= 0 && total != reported)) {
                throw new Failure(INCOMPLETE_SNAPSHOT);
            }
            total = reported;
            var array = page.path("row");
            if (!array.isArray() || array.size() != Math.min(PAGE, total - start + 1)) throw new Failure(INCOMPLETE_SNAPSHOT);
            for (var raw : array) {
                var row = SeoulRow.read(raw, live);
                if (!row.code().matches("[0-9]{1,20}") || rows.putIfAbsent(row.code(), row) != null) {
                    throw new Failure(INCOMPLETE_SNAPSHOT);
                }
            }
        }
        return rows;
    }

    private JsonNode fetch(URI uri, String service, long deadline) {
        var operation = service.equals("GetParkingInfo") ? ExternalCallMetrics.Operation.SEOUL_REALTIME : ExternalCallMetrics.Operation.SEOUL_GUIDE;
        for (int attempt = 0; ; attempt++) {
            try {
                return metrics.attempt(operation, () -> once(uri, service, deadline));
            } catch (Failure failure) {
                if (attempt > 0 || !failure.retryable || deadline - System.nanoTime() < Duration.ofMillis(180).toNanos()) throw failure;
                try {
                    Thread.sleep(Duration.ofMillis(120));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new Failure(SOURCE_TIMEOUT);
                }
            }
        }
    }

    private JsonNode once(URI uri, String service, long deadline) {
        long budget = Math.min(policy.requestTimeout().toNanos(), deadline - System.nanoTime());
        if (budget <= 0) throw new Failure(SOURCE_TIMEOUT);
        var request = HttpRequest.newBuilder(uri).timeout(Duration.ofNanos(budget)).header("Accept", "application/json").GET().build();
        var future = http.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
        HttpResponse<byte[]> response;
        try {
            response = future.get(budget, TimeUnit.NANOSECONDS);
        } catch (InterruptedException failure) {
            Thread.currentThread().interrupt();
            future.cancel(true);
            throw new Failure(SOURCE_TIMEOUT);
        } catch (TimeoutException failure) {
            future.cancel(true);
            throw new Failure(SOURCE_TIMEOUT, true, null);
        } catch (ExecutionException failure) {
            throw failure.getCause() instanceof java.net.http.HttpTimeoutException
                ? new Failure(SOURCE_TIMEOUT, true, null)
                : new Failure(SOURCE_HTTP, failure.getCause() instanceof IOException, null);
        }
        int status = response.statusCode();
        if (status == 401 || status == 403) throw new Failure(SOURCE_AUTH);
        if (status == 429) throw new Failure(SOURCE_LIMIT, false, retryAfter(response));
        if (status != 200) throw new Failure(SOURCE_HTTP, status >= 500, null);
        if (response.body().length > MAX_RESPONSE_BYTES) throw new Failure(SOURCE_RESPONSE);
        JsonNode root;
        try {
            root = json.readTree(response.body());
        } catch (RuntimeException failure) {
            throw new Failure(SOURCE_RESPONSE);
        }
        if (root == null || !root.isObject()) throw new Failure(SOURCE_RESPONSE);
        var result = root.path("RESULT");
        if (result.isMissingNode()) result = root.path(service).path("RESULT");
        return switch (SeoulRow.text(result, "CODE")) {
            case "INFO-000" -> root;
            case "INFO-100", "ERROR-290", "ERROR-291" -> throw new Failure(SOURCE_AUTH);
            case "ERROR-337", "INFO-300" -> throw new Failure(SOURCE_LIMIT);
            case "ERROR-500", "ERROR-600", "ERROR-601" -> throw new Failure(SOURCE_HTTP, true, null);
            case "INFO-200" -> throw new Failure(INCOMPLETE_SNAPSHOT);
            default -> throw new Failure(SOURCE_RESPONSE);
        };
    }

    private Duration retryAfter(HttpResponse<?> response) {
        var value = response.headers().firstValue("Retry-After").orElse("").strip();
        if (value.matches("[0-9]{1,8}")) return Duration.ofSeconds(Long.parseLong(value));
        try {
            return Duration.between(clock.instant(), ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant());
        } catch (RuntimeException failure) {
            return null;
        }
    }

    static final class Failure extends RuntimeException {
        final AvailabilityResponse.Issue issue;
        final boolean retryable;
        final Duration retryAfter;

        Failure(AvailabilityResponse.Issue issue) { this(issue, false, null); }
        Failure(AvailabilityResponse.Issue issue, boolean retryable, Duration retryAfter) {
            super(issue.name());
            this.issue = issue;
            this.retryable = retryable;
            this.retryAfter = retryAfter;
        }
    }
}
