package com.parkpredict.api.place;

import com.parkpredict.api.observability.ExternalCallMetrics;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
class KakaoPlaceClient {
    private static final URI ENDPOINT = URI.create("https://dapi.kakao.com/v2/local/search/keyword.json");
    private static final int MAX_RESPONSE = 128 * 1024;
    private final String key;
    private final URI endpoint;
    private final RestClient http;
    private final ObjectMapper json;
    private final ExternalCallMetrics metrics;

    @Autowired
    KakaoPlaceClient(@Value("${KAKAO_REST_API_KEY:}") String key, ObjectMapper json, ExternalCallMetrics metrics) {
        this(key, json, ENDPOINT, Duration.ofSeconds(2), metrics);
    }

    KakaoPlaceClient(String key, ObjectMapper json, URI endpoint, Duration timeout) {
        this(key, json, endpoint, timeout, ExternalCallMetrics.UNOBSERVED);
    }

    KakaoPlaceClient(String key, ObjectMapper json, URI endpoint, Duration timeout, ExternalCallMetrics metrics) {
        this.key = key.trim();
        this.endpoint = endpoint;
        this.json = json;
        this.metrics = metrics;
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
            .connectTimeout(timeout).followRedirects(HttpClient.Redirect.NEVER).build());
        factory.setReadTimeout(timeout);
        http = RestClient.builder().requestFactory(factory).build();
    }

    PlaceSearchResult search(String query, int page, int limit) {
        if (key.isEmpty()) throw Failure.UNCONFIGURED.exception();
        var uri = UriComponentsBuilder.fromUri(endpoint).queryParam("query", "{query}")
            .queryParam("page", page).queryParam("size", limit)
            .encode().buildAndExpand(Map.of("query", query)).toUri();
        try {
            return metrics.attempt(ExternalCallMetrics.Operation.KAKAO_SEARCH, () -> fetch(uri, page));
        } catch (PlaceException exception) {
            if (!exception.failure.retryable) throw exception;
            try {
                Thread.sleep(Duration.ofMillis(180));
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw exception;
            }
            return metrics.attempt(ExternalCallMetrics.Operation.KAKAO_SEARCH, () -> fetch(uri, page));
        }
    }

    private PlaceSearchResult fetch(URI uri, int page) {
        try {
            return http.get().uri(uri).header("Authorization", "KakaoAK " + key)
                .exchange((_, response) -> {
                    int status = response.getStatusCode().value();
                    if (status == 401 || status == 403) throw Failure.AUTH.exception();
                    if (status == 429) throw Failure.QUOTA.exception();
                    if (status == 502 || status == 503 || status == 504) throw Failure.TEMPORARY.exception();
                    if (status != 200 && status != 400) throw Failure.RESPONSE.exception();
                    var bytes = response.getBody().readNBytes(MAX_RESPONSE + 1);
                    if (bytes.length > MAX_RESPONSE) throw Failure.RESPONSE.exception();
                    var body = readJson(bytes);
                    if (status == 400) {
                        int code = body.path("code").asInt(0);
                        if (code == -10) throw Failure.QUOTA.exception();
                        if (code == -401 || code == -403) throw Failure.AUTH.exception();
                        throw Failure.RESPONSE.exception();
                    }
                    return parse(body, page);
                });
        } catch (RestClientException exception) {
            if (exception.contains(IOException.class)) throw Failure.TEMPORARY.exception();
            throw Failure.RESPONSE.exception();
        }
    }

    private JsonNode readJson(byte[] bytes) {
        try {
            var node = json.readTree(bytes);
            if (node == null || !node.isObject()) throw Failure.RESPONSE.exception();
            return node;
        } catch (tools.jackson.core.JacksonException exception) {
            throw Failure.RESPONSE.exception();
        }
    }

    private PlaceSearchResult parse(JsonNode body, int page) {
        KakaoPayload payload;
        try {
            payload = json.treeToValue(body, KakaoPayload.class);
        } catch (tools.jackson.core.JacksonException exception) {
            throw Failure.RESPONSE.exception();
        }
        if (payload.meta == null || payload.meta.end == null || payload.documents == null) throw Failure.RESPONSE.exception();
        var items = new ArrayList<Place>();
        for (var document : payload.documents) {
            if (document == null || document.id == null || document.id.isBlank() || document.name == null || document.name.isBlank()) {
                throw Failure.RESPONSE.exception();
            }
            items.add(new Place(document.id, document.name, text(document.address), text(document.roadAddress),
                coordinate(document.longitude, 180), coordinate(document.latitude, 90)));
        }
        return new PlaceSearchResult(List.copyOf(items), page < 3 && !payload.meta.end);
    }

    private static String text(String value) { return value == null ? "" : value; }

    private static double coordinate(String text, int max) {
        if (text == null) throw Failure.RESPONSE.exception();
        try {
            var value = Double.parseDouble(text);
            if (Double.isFinite(value) && Math.abs(value) <= max) return value;
        } catch (NumberFormatException ignored) {
            // 응답 원문과 인증 헤더는 공개 오류에 포함하지 않는다.
        }
        throw Failure.RESPONSE.exception();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record KakaoPayload(KakaoMeta meta, List<KakaoDocument> documents) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record KakaoMeta(@JsonProperty("is_end") Boolean end) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record KakaoDocument(String id, @JsonProperty("place_name") String name,
                                 @JsonProperty("address_name") String address, @JsonProperty("road_address_name") String roadAddress,
                                 @JsonProperty("x") String longitude, @JsonProperty("y") String latitude) {}

    record Place(String id, String name, String address, String roadAddress, double longitude, double latitude) {}
    record PlaceSearchResult(List<Place> items, boolean hasNext) {}

    enum Failure {
        UNCONFIGURED(HttpStatus.SERVICE_UNAVAILABLE, "장소 검색 설정을 확인해 주세요.", false),
        AUTH(HttpStatus.BAD_GATEWAY, "장소 검색 서비스 인증을 확인해 주세요.", false),
        QUOTA(HttpStatus.TOO_MANY_REQUESTS, "장소 검색 사용 한도에 도달했습니다.", false),
        TEMPORARY(HttpStatus.SERVICE_UNAVAILABLE, "장소 검색 서비스 응답이 지연되고 있습니다.", true),
        RESPONSE(HttpStatus.BAD_GATEWAY, "장소 검색 응답을 처리할 수 없습니다.", false);

        final HttpStatus status;
        final String message;
        final boolean retryable;

        Failure(HttpStatus status, String message, boolean retryable) {
            this.status = status;
            this.message = message;
            this.retryable = retryable;
        }

        PlaceException exception() { return new PlaceException(this); }
    }

    static final class PlaceException extends RuntimeException {
        final Failure failure;

        PlaceException(Failure failure) {
            super(failure.message);
            this.failure = failure;
        }
    }
}
