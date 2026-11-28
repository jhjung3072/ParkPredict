package com.parkpredict.api.importer;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NationalParkingSourceTest {
    static final JsonMapper JSON = JsonMapper.builder().build();

    static String fixture(String name) throws IOException {
        try (var input = NationalParkingSourceTest.class.getResourceAsStream("/fixtures/parking/" + name)) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test
    void readsActualEnvelopeShapeAndEncodesKeyOnce() throws Exception {
        var counter = new AtomicInteger();
        var uri = new java.util.concurrent.atomic.AtomicReference<String>();
        try (var server = new SourceServer((http) -> {
            uri.set(http.getRequestURI().getRawQuery());
            int page = counter.incrementAndGet();
            return new Reply(200, fixture("page-" + page + ".json"));
        })) {
            try (var client = server.client("dummy%2Bkey%2F%3D")) {
                var page = client.fetch(1, 2);
                assertThat(page.total()).isEqualTo(3);
                assertThat(page.rows()).hasSize(2);
                assertThat(uri.get()).contains("serviceKey=dummy%2Bkey%2F%3D", "pageNo=1", "numOfRows=2", "type=json");
                assertThat(client.fetch(2, 2).rows()).hasSize(1);
            }
        }
    }

    @Test
    void distinguishesAuthorizationAndQuotaWithoutRetries() throws Exception {
        assertFailure(200, fixture("auth-error.xml"), "SOURCE_AUTH", 1);
        assertFailure(200, "{\"header\":{\"resultCode\":\"22\"}}", "SOURCE_LIMIT", 1);
        assertFailure(429, "", "SOURCE_LIMIT", 1);
        assertFailure(200, "{\"header\":{\"resultCode\":\"99\"}}", "SOURCE_RESPONSE", 1);
    }

    @Test
    void retriesTransientHttpOnlyToTheConfiguredLimit() throws Exception {
        assertFailure(503, "", "SOURCE_RESPONSE", 3);
        assertFailure(400, "", "SOURCE_RESPONSE", 1);
    }

    @Test
    void capsReadTimeoutAndRetries() throws Exception {
        var attempts = new AtomicInteger();
        try (var server = new SourceServer(http -> {
            attempts.incrementAndGet();
            try {
                Thread.sleep(700);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return new Reply(200, "");
        });
             var client = new NationalParkingSourceClient(server.endpoint(), "dummy",
                 Duration.ofMillis(150), Duration.ofMillis(30), JSON)) {
            assertThatThrownBy(() -> client.fetch(1, 2)).hasMessage("SOURCE_TIMEOUT");
            assertThat(attempts.get()).isBetween(1, 3);
        }
    }

    @Test
    void distinguishesEmptyCatalogFromMissingPagePayload() throws Exception {
        try (var server = new SourceServer(http -> new Reply(200,
                "{\"header\":{\"resultCode\":\"00\"},\"body\":{\"pageNo\":1,\"numOfRows\":2,\"totalCount\":0,\"items\":[]}}"));
             var client = server.client("dummy")) {
            assertThat(client.fetch(1, 2).rows()).isEmpty();
        }
        assertFailure(200, "{\"header\":{\"resultCode\":\"00\"},\"body\":{\"pageNo\":1,\"numOfRows\":2,\"totalCount\":3}}",
            "SOURCE_RESPONSE", 1);
        assertFailure(200, "{\"header\":{\"resultCode\":\"00\"},\"body\":{\"items\":{\"item\":{}}}}",
            "SOURCE_RESPONSE", 1);
    }

    @Test
    void normalizesZeroAmountsMissingCoordinatesAndSourceIdentifiers() throws Exception {
        var rows = JSON.readTree(fixture("page-1.json")).path("body").path("items").path("item");
        var normalizer = new ParkingRecordNormalizer(true, LocalDate.of(2026, 11, 28));
        var first = normalizer.normalize(rows.get(0));
        assertThat(first.externalId()).isEqualTo("0001");
        assertThat(first.payload()).containsEntry("longitude", 126.978).containsEntry("latitude", 37.5665)
            .containsEntry("total_spaces", 0).containsEntry("provider_code", "001");
        assertThat(JSON.valueToTree(first.payload()).path("fee_terms").path("basicWon").asInt()).isZero();
        assertThat(JSON.valueToTree(first.payload()).path("fee_terms").path("extraWon").isMissingNode()).isTrue();
        assertThat(normalizer.normalize(rows.get(1)).payload()).containsEntry("location_status", "INVALID");
        assertThat(normalizer.normalize(JSON.readTree(fixture("page-2.json")).path("body").path("items").path("item").get(0))
            .payload()).containsEntry("location_status", "MISSING");
        assertThat(new ParkingRecordNormalizer(false, LocalDate.of(2026, 11, 28)).normalize(rows.get(0))
            .payload()).containsEntry("location_status", "UNVERIFIED_CRS").doesNotContainKeys("longitude", "latitude");
        assertThat(normalizer.normalize(JSON.readTree("""
            {"prkplceNo":"5","prkplceNm":"fixture","latitude":"126.9780","longitude":"37.5665",
            "basicCharge":"NaN","referenceDate":"2099-01-01"}
            """)).payload()).containsEntry("location_status", "INVALID").doesNotContainKey("reference_date");
    }

    @Test
    void preservesSourceCoordinateTextAndAcceptsValidIslandPoints() {
        var normalizer = new ParkingRecordNormalizer(true, LocalDate.of(2026, 11, 28));
        var island = normalizer.normalize(JSON.readTree("""
            {"prkplceNo":"island","prkplceNm":"검증 시설","latitude":"33.1176000","longitude":"126.2682000",
             "pwdbsPpkZoneYn":"Y"}
            """)).payload();
        assertThat(island).containsEntry("source_latitude", "33.1176000")
            .containsEntry("source_longitude", "126.2682000").containsEntry("location_status", "VALID")
            .containsEntry("accessible_parking", true);
        var dokdo = normalizer.normalize(JSON.readTree("""
            {"prkplceNo":"east","prkplceNm":"검증 시설","latitude":"37.24166","longitude":"131.86452"}
            """)).payload();
        assertThat(dokdo).containsEntry("location_status", "VALID");

        for (var coordinate : new String[]{"NaN", "Infinity", "0", "50", "126.2682"}) {
            var invalid = normalizer.normalize(JSON.readTree("""
                {"prkplceNo":"bad","prkplceNm":"검증 시설","latitude":"%s","longitude":"126.2682"}
                """.formatted(coordinate))).payload();
            assertThat(invalid).containsEntry("source_latitude", coordinate).containsEntry("location_status", "INVALID")
                .doesNotContainKey("latitude");
        }
        assertThat(normalizer.normalize(JSON.readTree("""
            {"prkplceNo":"missing","prkplceNm":"검증 시설","latitude":"","longitude":null}
            """)).payload()).containsEntry("source_latitude", "").containsEntry("location_status", "MISSING")
            .doesNotContainKey("source_longitude");
    }

    private static void assertFailure(int status, String body, String reason, int expectedAttempts) throws Exception {
        var attempts = new AtomicInteger();
        try (var server = new SourceServer(http -> {
            attempts.incrementAndGet();
            return new Reply(status, body);
        });
             var client = server.client("dummy-secret")) {
            assertThatThrownBy(() -> client.fetch(1, 2)).hasMessage(reason);
            assertThat(attempts.get()).isEqualTo(expectedAttempts);
        }
    }

    record Reply(int status, String body) {}

    @FunctionalInterface
    interface Responder {
        Reply reply(com.sun.net.httpserver.HttpExchange exchange) throws IOException;
    }

    static final class SourceServer implements AutoCloseable {
        private final HttpServer server;
        private final java.util.concurrent.ExecutorService executor =
            java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();

        SourceServer(Responder responder) throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(executor);
            server.createContext("/parking", exchange -> {
                try (exchange) {
                    var reply = responder.reply(exchange);
                    var bytes = reply.body().getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(reply.status(), bytes.length);
                    exchange.getResponseBody().write(bytes);
                }
            });
            server.start();
        }

        URI endpoint() {
            return URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/parking");
        }

        NationalParkingSourceClient client(String token) {
            return new NationalParkingSourceClient(endpoint(), token, Duration.ofSeconds(2), Duration.ofMillis(10), JSON);
        }

        @Override
        public void close() {
            server.stop(0);
            executor.shutdownNow();
        }
    }
}
