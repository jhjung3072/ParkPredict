package com.parkpredict.api.importer;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import static com.parkpredict.api.importer.ImportFailure.Reason.*;

final class NationalParkingSourceClient implements AutoCloseable {
    static final URI ENDPOINT = URI.create("https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api");
    private static final int MAX_PAGE_BYTES = 16 * 1024 * 1024;
    private static final int MAX_ATTEMPTS = 3;
    private static final Pattern XML_CODE = Pattern.compile("<returnReasonCode>\\s*(\\d{1,3})\\s*</returnReasonCode>");

    private final URI endpoint;
    private final String encodedKey;
    private final HttpClient transport;
    private final RestClient client;
    private final JsonMapper mapper;
    private final Duration backoff;
    private int attempts;

    NationalParkingSourceClient(URI endpoint, String key, Duration timeout, Duration backoff, JsonMapper mapper) {
        this.endpoint = endpoint;
        this.backoff = backoff;
        this.mapper = mapper;
        encodedKey = encodeKey(key);
        transport = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        var requests = new JdkClientHttpRequestFactory(transport);
        requests.setReadTimeout(timeout);
        client = RestClient.builder().requestFactory(requests).build();
    }

    Page fetch(int page, int size) {
        var uri = URI.create(endpoint + "?serviceKey=" + encodedKey + "&pageNo=" + page
            + "&numOfRows=" + size + "&type=json");
        for (int attempt = 1; ; attempt++) {
            try {
                attempts++;
                var response = client.get().uri(uri).exchange((request, reply) -> {
                    var status = reply.getStatusCode().value();
                    if (status == 401 || status == 403) throw new ImportFailure(SOURCE_AUTH);
                    if (status == 429) throw new ImportFailure(SOURCE_LIMIT);
                    if (status == 502 || status == 503 || status == 504) throw new Retryable(SOURCE_RESPONSE);
                    if (!reply.getStatusCode().is2xxSuccessful()) throw new ImportFailure(SOURCE_RESPONSE);
                    return reply.getBody().readNBytes(MAX_PAGE_BYTES + 1);
                });
                return parse(response);
            } catch (ResourceAccessException failure) {
                var cause = failure.getMostSpecificCause();
                retry(attempt, cause instanceof HttpTimeoutException || cause instanceof java.net.SocketTimeoutException
                    ? SOURCE_TIMEOUT : SOURCE_RESPONSE);
            } catch (Retryable failure) {
                retry(attempt, failure.reason);
            } catch (RestClientException failure) {
                throw new ImportFailure(SOURCE_RESPONSE);
            }
        }
    }

    private Page parse(byte[] bytes) {
        if (bytes.length == 0 || bytes.length > MAX_PAGE_BYTES) throw new ImportFailure(SOURCE_RESPONSE);
        var body = new String(bytes, StandardCharsets.UTF_8).strip();
        if (body.startsWith("<")) {
            var match = XML_CODE.matcher(body);
            throw new ImportFailure(match.find() ? providerError(match.group(1)) : SOURCE_RESPONSE);
        }

        JsonNode root;
        try {
            root = mapper.readTree(bytes);
        } catch (tools.jackson.core.JacksonException failure) {
            throw new ImportFailure(SOURCE_RESPONSE);
        }
        var gateway = root.path("OpenAPI_ServiceResponse").path("cmmMsgHeader").path("returnReasonCode");
        if (!gateway.isMissingNode()) throw new ImportFailure(providerError(gateway.asString("")));

        // 승인 응답의 최상위 header/body와 items.item 배열을 지원한다.
        var code = root.path("header").path("resultCode").asString("");
        if (!"00".equals(code) && !"0".equals(code)) throw new ImportFailure(providerError(code));
        var pageBody = root.path("body");
        var items = pageBody.path("items");
        if (items.isObject()) items = items.path("item");
        if (!items.isArray()) throw new ImportFailure(SOURCE_RESPONSE);
        var rows = new ArrayList<JsonNode>();
        items.forEach(rows::add);
        return new Page(readCount(pageBody, "pageNo"), readCount(pageBody, "numOfRows"),
            readCount(pageBody, "totalCount"), List.copyOf(rows));
    }

    private static int readCount(JsonNode body, String name) {
        try {
            int value = Integer.parseInt(body.path(name).asString(""));
            if (value >= 0) return value;
        } catch (NumberFormatException ignored) {
            // 원천의 본문이나 URL을 오류에 포함하지 않는다.
        }
        throw new ImportFailure(SOURCE_RESPONSE);
    }

    private static ImportFailure.Reason providerError(String code) {
        return switch (code) {
            case "20", "30", "31", "32" -> SOURCE_AUTH;
            case "22" -> SOURCE_LIMIT;
            default -> SOURCE_RESPONSE;
        };
    }

    private void retry(int attempt, ImportFailure.Reason reason) {
        if (attempt >= MAX_ATTEMPTS || Thread.currentThread().isInterrupted()) throw new ImportFailure(reason);
        try {
            Thread.sleep(backoff.multipliedBy(1L << (attempt - 1)));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new ImportFailure(reason);
        }
    }

    private static String encodeKey(String key) {
        try {
            // 이미 인코딩된 키도 한 번만 URL에 인코딩한다.
            var decoded = URLDecoder.decode(key.replace("+", "%2B"), StandardCharsets.UTF_8);
            return URLEncoder.encode(decoded, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException invalid) {
            throw new ImportFailure(CONFIGURATION);
        }
    }

    int attempts() {
        return attempts;
    }

    @Override
    public void close() {
        transport.close();
    }

    record Page(int number, int size, int total, List<JsonNode> rows) {}

    private static final class Retryable extends RuntimeException {
        private final ImportFailure.Reason reason;

        private Retryable(ImportFailure.Reason reason) {
            this.reason = reason;
        }
    }
}
