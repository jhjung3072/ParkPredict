package com.parkpredict.api.parking;

import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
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
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "spring.jpa.properties.hibernate.generate_statistics=true")
@ActiveProfiles("test")
@Testcontainers
class ParkingSearchIntegrationTest {
    private static final String PATH = "/api/v1/parking-lots";
    private static final String CENTER = "longitude=126.978&latitude=37.5665&radiusM=450";
    private static final String A = "00000000-0000-0000-0000-000000000001";
    private static final String B = "00000000-0000-0000-0000-000000000002";
    private static final String EDGE = "00000000-0000-0000-0000-000000000003";
    private static final String NO_LOCATION = "00000000-0000-0000-0000-000000000005";
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Container
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres")).withDatabaseName("parking_search_test");

    @Autowired JdbcTemplate jdbc;
    @Autowired EntityManagerFactory entities;
    @LocalServerPort int port;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE parkpredict.ts_parking_mapping, parkpredict.parking_source_mapping, parkpredict.parking_lot, parkpredict.import_run");
        insert(1, "Alpha", 126.978, 37.5665, "PUBLIC", "PAID", 40, true);
        insert(2, "Alpha", 126.978, 37.5665, "PRIVATE", "FREE", 40, false);
        insert(3, "Edge", 126.982, 37.5665, "PUBLIC", "FREE", 20, true);
        insert(4, "Outside", 127.0, 37.5665, "PUBLIC", "FREE", 15, null);
        insert(5, "Unknown", null, null, "PUBLIC", null, null, null);
    }

    @Test
    void boundsIncludeTheEdgeAndReportTruncation() throws Exception {
        var path = PATH + "/map?west=126.975&south=37.565&east=126.982&north=37.568";
        assertThat(ids(path)).containsExactly(A, B, EDGE);
        var page = json(path + "&limit=1", 200);
        assertThat(page.path("truncated").asBoolean()).isTrue();
        assertThat(page.path("nextCursor").isNull()).isTrue();
        assertThat(ids(path + "&ownership=PUBLIC&feeType=FREE&minSpaces=20&accessibleParking=true"))
            .containsExactly(EDGE);
    }

    @Test
    void filtersBeforePagingAndSortsByMetersThenUuid() throws Exception {
        var path = PATH + "/nearby?" + CENTER;
        assertThat(ids(path)).containsExactly(A, B, EDGE);
        assertThat(ids(PATH + "?mode=radius&" + CENTER + "&feeType=FREE&minSpaces=30")).containsExactly(B);
        assertThat(ids(PATH + "/nearby?longitude=126.978&latitude=37.5665&radiusMeters=10"))
            .containsExactly(A, B);
        assertThat(json(path, 200).path("items").get(2).path("distanceM").asDouble()).isBetween(350.0, 360.0);
        var cursor = json(path + "&limit=1", 200).path("nextCursor").asString();
        assertThat(ids(path + "&limit=1&cursor=" + cursor)).containsExactly(B);
        assertThat(ids(path + "&name=NoMatch")).isEmpty();
    }

    @Test
    void filtersUnlocatedFacilitiesAndPaginatesWithStableSortKeys() throws Exception {
        assertThat(ids(PATH + "?name=alp&address=fixture&lotType=OFF_STREET")).containsExactly(A, B);
        assertThat(ids(PATH + "?accessibleParking=false")).containsExactly(B);
        assertThat(ids(PATH + "?validLocation=false")).containsExactly(NO_LOCATION);
        assertThat(ids(PATH + "?minSpaces=39&sort=spaces")).containsExactly(A, B);
        assertThat(ids(PATH + "?name=%25")).isEmpty();
        for (var sort : new String[]{"id", "name", "spaces"}) {
            var request = PATH + "?sort=" + sort + "&limit=1";
            var first = json(request, 200);
            var cursor = first.path("nextCursor").asString();
            assertThat(ids(request + "&cursor=" + cursor)).containsExactly(B);
            json(request + "&cursor=" + cursor + "&feeType=FREE", 400);
        }
        var lastNumeric = json(PATH + "?sort=spaces&limit=4", 200).path("nextCursor").asString();
        assertThat(ids(PATH + "?sort=spaces&limit=4&cursor=" + lastNumeric)).containsExactly(NO_LOCATION);
        var cursor = json(PATH + "?limit=1", 200).path("nextCursor").asString();
        jdbc.update("""
            INSERT INTO parkpredict.import_run (source_code, status, finished_at)
            VALUES ('kr-standard-15012896','SUCCEEDED', clock_timestamp())
            """);
        json(PATH + "?limit=1&cursor=" + cursor, 409);
    }

    @Test
    void handlesDetailErrorsAndPublishesOpenApi() throws Exception {
        var detail = json(PATH + "/" + NO_LOCATION, 200);
        assertThat(detail.path("locationStatus").asString()).isEqualTo("MISSING");
        assertThat(detail.path("longitude").isNull()).isTrue();
        assertThat(detail.path("sourceCode").asString()).isEqualTo("kr-standard-15012896");
        assertThat(detail.path("feeTerms").path("basicWon").asInt()).isZero();
        assertThat(json(PATH + "/00000000-0000-0000-0000-000000000099", 404).path("code").asString())
            .isEqualTo("PARKING_LOT_NOT_FOUND");
        json(PATH + "/bad-id", 400);
        json(PATH + "/nearby?longitude=NaN&latitude=37&radiusM=1", 400);
        json(PATH + "/nearby?longitude=127&latitude=37&radiusM=10001", 400);
        json(PATH + "/nearby?longitude=127&latitude=37&radiusM=0", 400);
        json(PATH + "/map?west=128&south=37&east=127&north=38", 400);
        json(PATH + "/map?west=123&south=35&east=130&north=38", 400);
        json(PATH + "/map?west=126.975&south=37.565&east=126.982&north=37.568&longitude=127", 400);
        json(PATH + "?limit=101", 400);
        json(PATH + "?validLocation=xyz", 400);
        json(PATH + "?openOnly=true", 400);
        var contract = json("/v3/api-docs", 200);
        for (var route : new String[]{PATH, PATH + "/map", PATH + "/nearby", PATH + "/{id}"}) {
            var replies = contract.path("paths").path(route).path("get").path("responses");
            assertThat(replies.at("/200/content/application~1json/schema/$ref").asString()).startsWith("#/components/schemas/");
            assertThat(replies.at("/400/content/application~1problem+json/schema/$ref").asString())
                .isEqualTo("#/components/schemas/Problem");
        }
        var schemas = contract.at("/components/schemas");
        var itemRef = schemas.at("/ParkingSearchResult/properties/items/items/$ref").asString();
        var distance = schemas.path(itemRef.substring(itemRef.lastIndexOf('/') + 1)).at("/properties/distanceM/type");
        assertThat(distance.values().stream().map(node -> node.asString()).toList()).containsExactlyInAnyOrder("number", "null");
        assertThat(get("/swagger-ui/index.html").statusCode()).isEqualTo(200);
    }

    @Test
    void executesOnlyProjectionAndRevisionStatementsWithoutCountsOrNPlusOne() throws Exception {
        var statistics = entities.unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        assertThat(ids(PATH + "/nearby?" + CENTER)).hasSize(3);
        assertThat(statistics.getPrepareStatementCount()).isEqualTo(2);
        assertThat(statistics.getEntityLoadCount()).isZero();
        statistics.clear();
        assertThat(ids(PATH + "/map?west=126.975&south=37.565&east=126.982&north=37.568")).hasSize(3);
        assertThat(statistics.getPrepareStatementCount()).isEqualTo(1);
        statistics.clear();
        json(PATH + "/" + A, 200);
        assertThat(statistics.getPrepareStatementCount()).isEqualTo(1);
        assertThat(statistics.getEntityLoadCount()).isEqualTo(1);
    }

    private void insert(long ending, String name, Double longitude, Double latitude,
                        String ownership, String fee, Integer spaces, Boolean accessible) {
        jdbc.update("""
            INSERT INTO parkpredict.parking_lot
                (id,source_code,external_id,name,road_address,lot_type,ownership,fee_type,total_spaces,
                 accessible_parking,location,location_status,reference_date,fee_terms,operating_hours)
            VALUES (?,'kr-standard-15012896',?,?,'Fixture street','OFF_STREET',?,?,?,?,
                    ST_SetSRID(ST_MakePoint(?,?),4326),?,DATE '2024-01-01','{"basicWon":0}','{"weekdayOpen":"09:00"}')
            """, new UUID(0, ending), Long.toString(ending), name, ownership, fee, spaces, accessible,
            longitude, latitude, longitude == null ? "MISSING" : "VALID");
    }

    private java.util.List<String> ids(String path) throws Exception {
        return json(path, 200).path("items").values().stream().map(row -> row.path("id").asString()).toList();
    }

    private tools.jackson.databind.JsonNode json(String path, int status) throws Exception {
        var response = get(path);
        assertThat(response.statusCode()).as("%s -> %s", path, response.body()).isEqualTo(status);
        if (status >= 400) assertThat(response.headers().firstValue("content-type")).hasValue("application/problem+json");
        return MAPPER.readTree(response.body());
    }

    private HttpResponse<String> get(String path) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(10)).build(), HttpResponse.BodyHandlers.ofString());
        }
    }
}
