package com.parkpredict.api.observability;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "PARKPREDICT_SENTRY_ENABLED=true", "SENTRY_ENVIRONMENT=test", "SENTRY_TRACES_SAMPLE_RATE=1.0"
})
@ActiveProfiles({"test", "sentry"})
@Import(SentryEnvelopeIntegrationTest.Fixtures.class)
@DirtiesContext
@Testcontainers
class SentryEnvelopeIntegrationTest {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres"));

    private static final String SECRET = "fixture-secret-user-location-37.56";
    private static final String TRACE = "0123456789abcdef0123456789abcdef";
    private static final String PARENT = "abc123abc123abc1";
    private static final LinkedBlockingQueue<String> requests = new LinkedBlockingQueue<>();
    private static final HttpServer receiver = startReceiver();

    @LocalServerPort int port;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("SENTRY_API_DSN", () -> "http://" + "a".repeat(32) + "@127.0.0.1:" + receiver.getAddress().getPort() + "/1");
    }

    @AfterAll
    static void closeReceiver() { receiver.stop(0); }

    @Test
    void transmitsSanitizedErrorsAndTracesAndKeepsApiAvailableWhenDeliveryFails() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            assertThat(get(client, "/api/v1/parking-lots?limit=not-a-number").statusCode()).isEqualTo(400);
            assertThat(get(client, "/api/v1/parking-lots?limit=1").statusCode()).isEqualTo(200);
            var error = get(client, "/api/v1/sentry-envelope-fixture");
            assertThat(error.statusCode()).isEqualTo(500);
            var requestId = error.headers().firstValue("x-request-id").orElseThrow();
            var items = new ArrayList<String>();
            var deadline = System.nanoTime() + Duration.ofSeconds(8).toNanos();
            while (System.nanoTime() < deadline) {
                var next = requests.poll(300, TimeUnit.MILLISECONDS);
                if (next != null) items.add(next);
                if (items.stream().anyMatch(value -> value.contains("ParkPredict error"))
                    && items.stream().anyMatch(value -> value.contains("GET /api/v1/parking-lots"))) break;
            }
            requests.drainTo(items);
            assertThat(items).anySatisfy(value -> assertThat(value).contains("ParkPredict error", requestId, TRACE));
            assertThat(items).anySatisfy(value -> assertThat(value).contains("GET /api/v1/parking-lots", TRACE, PARENT, "PostgreSQL"));
            assertThat(items).allSatisfy(value -> assertThat(value).doesNotContain(SECRET, "Authorization", "SELECT"));
            assertThat(items.stream().filter(value -> value.contains("ParkPredict error"))).hasSize(1);
            assertThat(get(client, "/api/v1/parking-lots?limit=1").statusCode()).isEqualTo(200);
        }
    }

    private HttpResponse<String> get(HttpClient client, String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
            .timeout(Duration.ofSeconds(6))
            .header("Authorization", "Bearer " + SECRET)
            .header("sentry-trace", TRACE + "-" + PARENT + "-1")
            .header("baggage", "sentry-environment=" + SECRET + ",sentry-public_key=" + "a".repeat(32))
            .build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private static HttpServer startReceiver() {
        try {
            var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/1/envelope/", exchange -> {
                try (var input = "gzip".equals(exchange.getRequestHeaders().getFirst("Content-Encoding"))
                    ? new GZIPInputStream(exchange.getRequestBody()) : exchange.getRequestBody()) {
                    requests.add(new String(input.readAllBytes(), StandardCharsets.UTF_8));
                    exchange.sendResponseHeaders(503, -1);
                } finally {
                    exchange.close();
                }
            });
            server.start();
            return server;
        } catch (IOException failure) {
            throw new IllegalStateException("Cannot start local envelope receiver", failure);
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class Fixtures {
        @Bean FixtureController envelopeFixture() { return new FixtureController(); }
    }

    @RestController
    static class FixtureController {
        @GetMapping("/api/v1/sentry-envelope-fixture")
        String failure() { throw new IllegalStateException(SECRET); }
    }
}
