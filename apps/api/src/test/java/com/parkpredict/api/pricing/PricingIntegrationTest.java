package com.parkpredict.api.pricing;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Collections;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"spring.data.redis.port=1", "spring.data.redis.connect-timeout=120ms", "spring.data.redis.timeout=120ms"})
@ActiveProfiles("test")
@Testcontainers
class PricingIntegrationTest {
    private static final String ROOT = "/api/v1/parking-lots";
    private static final String A = "aa700000-0000-4000-8000-000000000001";
    private static final String B = "aa700000-0000-4000-8000-000000000002";
    private static final String MISSING = "aa700000-0000-4000-8000-000000000099";
    private static final String ARRIVAL = "2026-12-01T02:00:00Z";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres"));

    @Autowired JdbcTemplate jdbc;
    @MockitoSpyBean NamedParameterJdbcTemplate queries;
    @LocalServerPort int port;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE parkpredict.ts_parking_mapping, parkpredict.parking_source_mapping, parkpredict.parking_lot, parkpredict.import_run");
        jdbc.update("""
            insert into parkpredict.parking_lot(id,source_code,external_id,name,fee_type,fee_terms,operating_hours,location_status,reference_date)
            values (?::uuid,'kr-standard-15012896','pricing-a','주차장 A','PAID',
              '{"basicMinutes":30,"basicWon":1000,"extraMinutes":10,"extraWon":300,"dayPermitWon":1200,"dayPermitMinutes":10}',
              '{"days":["평일"],"weekdayOpen":"09:00","weekdayClose":"17:00"}','MISSING','2026-10-01'),
            (?::uuid,'kr-standard-15012896','pricing-b','주차장 B','MIXED', '{}', '{}', 'MISSING', '2026-10-02')
            """, A, B);
        clearInvocations(queries);
    }

    @Test
    void oneSqlReturnsUniqueItemsAndEstimateWithRedisUnreachable() throws Exception {
        var response = send(ROOT + "/fee-estimates/query", body("\"" + A + "\",\"" + B + "\",\"" + A + "\",\"" + MISSING + "\"", "61"), 200);
        assertThat(response.path("items").size()).isEqualTo(3);
        assertThat(response.path("arrivalAt").asString()).endsWith("+09:00");
        assertThat(response.at("/items/0/amountWon").asLong()).isEqualTo(2200);
        assertThat(response.at("/items/0/breakdown/extraUnits").asInt()).isEqualTo(4);
        assertThat(response.at("/items/0/passes/dayPermitHours").asInt()).isEqualTo(10);
        assertThat(response.at("/items/0/operating/status").asString()).isEqualTo("WITHIN_HOURS");
        assertThat(response.at("/items/1/status").asString()).isEqualTo("UNSUPPORTED");
        assertThat(response.at("/items/2/status").asString()).isEqualTo("NOT_FOUND");
        assertThat(response.at("/items/2/amountWon").isNull()).isTrue();
        verify(queries, times(1)).query(anyString(), anyMap(), org.mockito.ArgumentMatchers.<RowMapper<Object>>any());
        assertThat(send(ROOT + "?limit=20", null, 200).path("items").size()).isEqualTo(2);
        assertThat(send(ROOT + "/availability/query", "{\"ids\":[\"" + A + "\"]}", 200).at("/items/0/status").asString())
            .isEqualTo("UNLINKED");
    }

    @Test
    void checksRequestLimitsTimesAndFractions() throws Exception {
        var endpoint = ROOT + "/fee-estimates/query";
        var ids = "\"" + A + "\"";
        for (var invalid : new String[] {"60.5","\"60\"","null","0","1441"}) {
            assertThat(send(endpoint, body(ids, invalid), 400).path("code").asString()).isEqualTo("INVALID_REQUEST");
        }
        send(endpoint, body("\"1-1-1-1-1\"", "60"), 400);
        send(endpoint, body(ids, "60").replace(ARRIVAL, "2026-02-30T02:00Z"), 400);
        send(endpoint, body(ids, "60").replace(ARRIVAL, "2026-12-01T02:00"), 400);
        send(endpoint, JSON.writeValueAsString(Map.of("ids", Collections.nCopies(301, A), "arrivalAt", ARRIVAL,
            "durationMinutes",60)),400);
    }

    @Test
    void seriesReadsAndCalculatesPolicyOnceAndDocumentsBothPaths() throws Exception {
        var query = "{\"arrivalAt\":\"" + ARRIVAL + "\",\"maxDurationMinutes\":41}";
        var graph = send(ROOT + "/" + A + "/fee-estimates/series", query, 200);
        assertThat(graph.at("/segments/1/fromMinute").asInt()).isEqualTo(31);
        assertThat(graph.at("/segments/2/amountWon").asLong()).isEqualTo(1600);
        verify(queries, times(1)).query(anyString(), anyMap(), org.mockito.ArgumentMatchers.<RowMapper<Object>>any());
        send(ROOT + "/" + MISSING + "/fee-estimates/series", query, 404);
        var openApi = send("/v3/api-docs", null, 200).path("paths");
        assertThat(openApi.path(ROOT + "/{id}/fee-estimates/series").path("post").path("responses").has("200")).isTrue();
        assertThat(openApi.path(ROOT + "/fee-estimates/query").path("post").path("responses").has("200")).isTrue();
    }

    private JsonNode send(String path, String body, int code) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (body == null) request.GET();
        else request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(response.body()).isEqualTo(code);
            if (code == 200 && path.contains("fee-estimates")) assertThat(response.headers().firstValue("Cache-Control")).contains("no-store");
            return JSON.readTree(response.body());
        }
    }

    private static String body(String ids, String minutes) {
        return "{\"ids\":[" + ids + "],\"arrivalAt\":\"" + ARRIVAL + "\",\"durationMinutes\":" + minutes + "}";
    }
}
