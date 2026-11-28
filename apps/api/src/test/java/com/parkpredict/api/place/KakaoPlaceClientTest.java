package com.parkpredict.api.place;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.IntFunction;

import static com.parkpredict.api.place.KakaoPlaceClient.Failure;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

class KakaoPlaceClientTest {
    private static final String VALID = """
        {"meta":{"is_end":false},"documents":[{"id":"1","place_name":"서울역","address_name":"서울 중구",
        "road_address_name":"세종대로","x":"126.97","y":"37.55"}]}
        """;
    private final AtomicInteger calls = new AtomicInteger();
    private final AtomicReference<String> authorization = new AtomicReference<>();
    private final AtomicReference<String> rawQuery = new AtomicReference<>();
    private HttpServer server;
    private URI endpoint;

    @BeforeEach
    void bind() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        endpoint = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/places");
    }

    @AfterEach
    void stop() { server.stop(0); }

    @Test
    void normalizesPlaceAndEncodesKoreanAndReservedQueryCharacters() {
        mock(_ -> new Reply(200, VALID));
        var result = client("fixture", 2000).search("서울역 + &#", 2, 8);
        assertThat(result.items()).containsExactly(new KakaoPlaceClient.Place("1", "서울역", "서울 중구", "세종대로", 126.97, 37.55));
        assertThat(result.hasNext()).isTrue();
        assertThat(authorization.get()).isEqualTo("KakaoAK fixture");
        assertThat(rawQuery.get()).isEqualTo("query=%EC%84%9C%EC%9A%B8%EC%97%AD%20%2B%20%26%23&page=2&size=8");
    }

    @ParameterizedTest
    @CsvSource({ "401, AUTH", "403, AUTH", "429, QUOTA", "400, QUOTA", "200, RESPONSE", "302, RESPONSE" })
    void permanentErrorsDoNotRetryOrExposeProviderData(int status, Failure expected) {
        mock(_ -> new Reply(status, status == 400 ? "{\"code\":-10,\"message\":\"fixture\"}" : "fixture"));
        var error = failure(client("fixture", 2000), expected);
        assertThat(error.getMessage()).doesNotContain("fixture", "localhost");
        assertThat(calls.get()).isEqualTo(1);
    }

    @Test
    void retriesTransientFailureOnce() {
        mock(call -> call == 1 ? new Reply(503, "") : new Reply(200, VALID));
        assertThat(client("fixture", 2000).search("서울역", 3, 8).hasNext()).isFalse();
        assertThat(calls.get()).isEqualTo(2);
    }

    @Test
    void rejectsInvalidCoordinates() {
        mock(_ -> new Reply(200, VALID.replace("37.55", "126.97")));
        failure(client("fixture", 2000), Failure.RESPONSE);
        assertThat(calls.get()).isEqualTo(1);
    }

    @Test
    void absentKeySkipsProvider() {
        failure(client("", 2000), Failure.UNCONFIGURED);
        assertThat(calls.get()).isZero();
    }

    @Test
    void timesOutWithSanitizedTemporaryFailure() {
        mock(_ -> {
            try { Thread.sleep(Duration.ofMillis(750)); }
            catch (InterruptedException exception) { Thread.currentThread().interrupt(); }
            return new Reply(200, VALID);
        });
        failure(client("fixture", 100), Failure.TEMPORARY);
    }

    private KakaoPlaceClient client(String key, int timeoutMillis) {
        return new KakaoPlaceClient(key, JsonMapper.builder().build(), endpoint, Duration.ofMillis(timeoutMillis));
    }

    private KakaoPlaceClient.PlaceException failure(KakaoPlaceClient client, Failure expected) {
        var error = catchThrowableOfType(KakaoPlaceClient.PlaceException.class, () -> client.search("서울역", 1, 8));
        assertThat(error).isNotNull();
        assertThat(error.failure).isEqualTo(expected);
        return error;
    }

    private void mock(IntFunction<Reply> reply) {
        server.createContext("/places", exchange -> {
            try (exchange) {
                authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
                rawQuery.set(exchange.getRequestURI().getRawQuery());
                var current = reply.apply(calls.incrementAndGet());
                var body = current.body.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(current.status, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
    }

    private record Reply(int status, String body) {}
}
