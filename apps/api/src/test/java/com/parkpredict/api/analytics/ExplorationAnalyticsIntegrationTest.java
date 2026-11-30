package com.parkpredict.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "parkpredict.analytics.enabled=true", "spring.kafka.bootstrap-servers=127.0.0.1:5", "spring.data.redis.port=1"
})
@ActiveProfiles("test")
@Testcontainers
class ExplorationAnalyticsIntegrationTest {
    private static final String A = "11000000-0000-4000-8000-000000000001";
    private static final String B = "11000000-0000-4000-8000-000000000002";
    private static final String C = "11000000-0000-4000-8000-000000000003";
    private static final String MISSING = "11000000-0000-4000-8000-000000000004";
    private static final String RANGE = "from=2026-11-29&to=2026-11-29&origin=BROWSER";
    private static final String BOX = "&west=126.8&south=37.3&east=127.2&north=37.7&zoom=";
    private static final String START = "2026-11-28T15:00:00Z";
    private static final String MID = "2026-11-29T08:12:00Z";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres"));

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired InteractionEventProcessor processor;
    @Autowired InteractionEventCodec codec;
    private final HttpClient client = HttpClient.newHttpClient();

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE interaction_event, interaction_event_facility, ts_parking_mapping, parking_source_mapping, parking_lot");
        parking(A, "서울 선택 시설", "서울특별시 종로구", null, "ST_SetSRID(ST_MakePoint(127,37.5),4326)");
        parking(B, "부산 비교 시설", "부산 해운대구", null, "ST_SetSRID(ST_MakePoint(129.16,35.16),4326)");
        parking(C, "좌표 없음", "주소 미확인", "서울 종로구", "NULL");
        var first = browser("PARKING_SELECTED", START, selection(A));
        assertThat(processor.process(first, source())).isEqualTo(InteractionEventProcessor.Result.STORED);
        assertThat(processor.process(first, source())).isEqualTo(InteractionEventProcessor.Result.DUPLICATE);
        store("PARKING_SELECTED", MID, selection(C));
        store("PARKING_SELECTED", "2026-11-29T15:00:00Z", selection(A));
        store("COMPARISON_EXECUTED", MID, "{\"parkingLotIds\":[\"" + A + "\",\"" + B + "\",\"" + MISSING + "\"],\"facilityCount\":3}");
        store("PARKING_SEARCHED", MID, "{\"mode\":\"BASIC\",\"filters\":[],\"resultCount\":3}");
        store("AVAILABILITY_REQUESTED", MID, "{\"targetCount\":3,\"action\":\"INITIAL\"}");
        store("FEE_ESTIMATED", MID, "{\"durationBand\":\"UP_TO_1_HOUR\",\"targetCount\":3,\"calculatedCount\":2}");
        var preference = "\"preset\":\"BALANCED\",\"weights\":{\"distance\":30,\"fee\":30,\"availability\":40}";
        store("RECOMMENDATION_PRESET_CONFIRMED", MID, "{" + preference + "}");
        store("RECOMMENDATION_EXECUTED", MID, "{" + preference + """
            ,"criteria":["DISTANCE","FEE"],"evaluatedCount":3,"rankedCount":1,"reviewCount":1,"excludedCount":1}
            """);
        var demo = JSON.readTree(codec.write(browser("PARKING_SELECTED", MID, selection(B)))).deepCopy();
        var node = (tools.jackson.databind.node.ObjectNode) demo;
        node.put("eventId", "d1400000-000a-4000-8000-000000000001");
        node.put("dataOrigin", "DEMO");
        assertThat(processor.process(codec.readRecord(JSON.writeValueAsBytes(node), Instant.parse(MID)), source()))
            .isEqualTo(InteractionEventProcessor.Result.STORED);
    }

    @Test
    void dashboardDefinesKstBoundariesAndPopulationWithoutABroker() throws Exception {
        assertThat(call("/actuator/health/analytics").statusCode()).isEqualTo(503);
        var report = json("/api/v1/analytics/dashboard?" + RANGE).path("report");
        assertThat(report.at("/summary/total").asLong()).isEqualTo(8);
        assertThat(report.at("/summary/referencedEvents").asLong()).isEqualTo(3);
        assertThat(report.at("/summary/locatedEvents").asLong()).isEqualTo(2);
        assertThat(report.at("/summary/missingFacilityReferences").asLong()).isOne();
        assertThat(report.at("/summary/missingCoordinateReferences").asLong()).isOne();
        assertThat(report.at("/daily/0/count").asLong()).isEqualTo(8);
        assertThat(report.at("/hours/0/count").asLong()).isOne();
        assertThat(report.at("/hours/17/count").asLong()).isEqualTo(7);
        assertThat(report.at("/weekdays/6/count").asLong()).isEqualTo(8);
        assertThat(report.path("types").size()).isEqualTo(7);
        assertThat(report.at("/weights/availability").asDouble()).isEqualTo(40);
        assertThat(report.at("/regions/0/key").asString()).isEqualTo("SEOUL");
        assertThat(report.at("/regions/0/count").asLong()).isEqualTo(3);
        assertThat(report.at("/facilities/0/comparisons").asLong()).isOne();
    }

    @Test
    void regionAndBboxSelectOnlySupportedLinksAndSeparateDemo() throws Exception {
        var seoul = json("/api/v1/analytics/dashboard?" + RANGE + "&region=SEOUL").path("report");
        assertThat(seoul.at("/summary/total").asLong()).isEqualTo(3);
        var busan = json("/api/v1/analytics/dashboard?" + RANGE + "&region=BUSAN&type=COMPARISON_EXECUTED").path("report");
        assertThat(busan.at("/summary/total").asLong()).isOne();
        assertThat(busan.at("/facilities/0/id").asString()).isEqualTo(B);

        var detail = json("/api/v1/analytics/map?" + RANGE + BOX + "14");
        assertThat(detail.path("resolution").asString()).isEqualTo("FACILITY");
        assertThat(detail.path("cells").size()).isOne();
        assertThat(detail.at("/cells/0/id").asString()).isEqualTo(A);
        assertThat(detail.at("/cells/0/count").asLong()).isEqualTo(2);
        var grid = json("/api/v1/analytics/map?" + RANGE + BOX + "7");
        assertThat(grid.path("gridDegrees").asDouble()).isEqualTo(0.35);
        assertThat(grid.at("/cells/0/id").isNull()).isTrue();
        assertThat(grid.at("/cells/0/selections").asLong()).isOne();
        assertThat(grid.at("/cells/0/comparisons").asLong()).isOne();
        assertThat(json("/api/v1/analytics/map?" + RANGE + BOX + "7&type=AVAILABILITY_REQUESTED").path("cells").size()).isZero();

        String demoRange = RANGE.replace("BROWSER", "DEMO");
        assertThat(json("/api/v1/analytics/dashboard?" + demoRange).at("/report/summary/total").asLong()).isOne();
        jdbc.update("DELETE FROM interaction_event WHERE data_origin = 'DEMO' AND event_id BETWEEN ?::uuid AND ?::uuid",
            "d1400000-000a-4000-8000-000000000000", "d1400000-000a-4000-8000-ffffffffffff");
        assertThat(json("/api/v1/analytics/dashboard?" + demoRange).at("/report/summary/total").asLong()).isZero();
        assertThat(json("/api/v1/analytics/dashboard?" + RANGE).at("/report/summary/total").asLong()).isEqualTo(8);
    }

    @Test
    void validatesDatesBoundsParametersAndEmptyGroups() throws Exception {
        for (var query : new String[] { "from=2026-01-01&to=2026-11-30&origin=DEMO", RANGE + "&type=UNKNOWN",
            RANGE + "&origin=DEMO", RANGE + "&foo=bar", RANGE.replace("2026-11-29", "2026-02-30") }) {
            assertThat(call("/api/v1/analytics/dashboard?" + query).statusCode()).isEqualTo(400);
        }
        assertThat(call("/api/v1/analytics/map?" + RANGE + "&west=127&south=38&east=126&north=39&zoom=8").statusCode()).isEqualTo(400);
        assertThat(call("/api/v1/analytics/map?" + RANGE + BOX + "23").statusCode()).isEqualTo(400);
        var empty = json("/api/v1/analytics/dashboard?" + RANGE + "&region=JEJU").path("report");
        assertThat(empty.at("/summary/total").asLong()).isZero();
        assertThat(empty.path("daily").size()).isOne();
        assertThat(empty.path("hours").size()).isEqualTo(24);
        assertThat(empty.path("weekdays").size()).isEqualTo(7);
    }

    private void parking(String id, String name, String road, String lot, String location) {
        jdbc.update("INSERT INTO parking_lot(id, source_code, external_id, name, road_address, lot_address, location_status, location)"
            + " VALUES (?::uuid, 'kr-standard-15012896', ?, ?, ?, ?, ?, " + location + ")",
            id, id, name, road, lot, location.equals("NULL") ? "MISSING" : "VALID");
    }

    private String selection(String id) { return "{\"parkingLotId\":\"" + id + "\",\"source\":\"LIST\"}"; }

    private void store(String type, String at, String payload) { processor.process(browser(type, at, payload), source()); }

    private InteractionEvent browser(String type, String at, String payload) {
        var json = "{\"eventId\":\"" + UUID.randomUUID() + "\",\"eventType\":\"" + type + "\",\"occurredAt\":\"" + at
            + "\",\"schemaVersion\":1,\"payload\":" + payload + "}";
        return codec.readInput(json.getBytes(StandardCharsets.UTF_8), Instant.parse(at));
    }

    private ConsumerRecord<byte[], byte[]> source() { return new ConsumerRecord<>(InteractionKafka.TOPIC, 0, 1L, null, null); }

    private HttpResponse<String> call(String path) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode json(String path) throws Exception {
        var response = call(path);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return JSON.readTree(response.body());
    }
}
