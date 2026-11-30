package com.parkpredict.api.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.core.env.Environment;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "management.server.port=0")
@ActiveProfiles({"test", "monitoring"})
@Testcontainers
class MonitoringMetricsIntegrationTest {
    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres"));

    @Container @ServiceConnection(name = "redis")
    static final GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse(
        "redis@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed"
    )).withExposedPorts(6379);

    @LocalServerPort int port;
    @Autowired Environment environment;
    @Autowired ExternalCallMetrics external;

    @Test
    void scrapesBoundedMetricsOnTheManagementPortAndCorrelatesApiErrors() throws Exception {
        var literal = UUID.randomUUID().toString();
        var endpoint = "/api/v1/parking-lots/" + literal;
        var missing = get(port, endpoint);
        assertThat(missing.statusCode()).isEqualTo(404);
        var requestId = missing.headers().firstValue("X-Request-ID").orElseThrow();
        assertThat(JsonMapper.builder().build().readTree(missing.body()).path("requestId").asString()).isEqualTo(requestId);
        assertThat(requestId).isNotEqualTo("caller-controlled");
        assertThat(get(port, "/actuator/prometheus").statusCode()).isEqualTo(404);
        assertThat(get(port, "/api/v1/unmapped/" + literal + "?q=fixture-secret").statusCode()).isEqualTo(404);
        assertThat(get(port, "/api/v1/analytics/dashboard?origin=DEMO&from=2026-11-04&to=2026-11-05").statusCode()).isEqualTo(200);

        external.attempt(ExternalCallMetrics.Operation.KAKAO_SEARCH, () -> "fixture");
        assertThatThrownBy(() -> external.attempt(ExternalCallMetrics.Operation.KAKAO_SEARCH,
            () -> { throw new IllegalStateException("fixture-secret"); })).isInstanceOf(IllegalStateException.class);

        int management = environment.getRequiredProperty("local.management.port", Integer.class);
        assertThat(management).isNotEqualTo(port);
        var scrape = get(management, "/actuator/prometheus");
        assertThat(scrape.statusCode()).isEqualTo(200);
        assertThat(scrape.body()).contains("http_server_requests_seconds_bucket", "uri=\"/api/v1/parking-lots/{id}\"",
            "uri=\"OTHER\"", "parkpredict_analytics_query_seconds", "parkpredict_external_requests_seconds",
            "provider=\"kakao\"", "outcome=\"SUCCESS\"", "outcome=\"FAILURE\"",
            "parkpredict_postgres_connections", "parkpredict_redis_memory_used_bytes",
            "parkpredict_kafka_committed_lag").doesNotContain(literal, requestId, "fixture-secret", "caller-controlled");
    }

    private HttpResponse<String> get(int targetPort, String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + targetPort + path))
            .header("X-Request-ID", "caller-controlled").build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }
}
