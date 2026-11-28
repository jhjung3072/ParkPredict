package com.parkpredict.api;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import com.jayway.jsonpath.JsonPath;
import com.parkpredict.api.importer.ImportCommand;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.ApplicationContext;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "KAKAO_REST_API_KEY=")
@ActiveProfiles("test")
@Testcontainers
class ParkPredictApiApplicationTests {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres")).withDatabaseName("parkpredict_test");

    @Container
    @ServiceConnection(name = "redis")
    static final GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse(
        "redis@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed"
    )).withExposedPorts(6379);

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    Flyway flyway;

    @Autowired
    StringRedisTemplate redisTemplate;

    @Autowired
    ApplicationContext context;

    @LocalServerPort
    int port;

    @Test
    void contextLoads() {
        assertThat(context.getBeansOfType(ImportCommand.class)).isEmpty();
    }

    @Test
    void placeContractValidatesBeforeProviderAndReturnsSanitizedProblems() throws Exception {
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
        var origin = "http://127.0.0.1:" + port;
        var invalid = client.send(HttpRequest.newBuilder(URI.create(origin + "/api/v1/places/search?query=a&query=b")).build(),
            HttpResponse.BodyHandlers.ofString());
        assertThat(invalid.statusCode()).isEqualTo(400);
        assertThat(invalid.headers().firstValue("Content-Type")).hasValue("application/problem+json");
        assertThat((String) JsonPath.read(invalid.body(), "$.fieldErrors[0].code")).isEqualTo("REPEATED_PARAMETER");
        var missing = client.send(HttpRequest.newBuilder(URI.create(origin + "/api/v1/places/search?query=Seoul")).build(),
            HttpResponse.BodyHandlers.ofString());
        assertThat(missing.statusCode()).isEqualTo(503);
        assertThat((String) JsonPath.read(missing.body(), "$.code")).isEqualTo("PLACE_UNCONFIGURED");
        assertThat(missing.body()).doesNotContain("Seoul", "Authorization");
        var contract = client.send(HttpRequest.newBuilder(URI.create(origin + "/v3/api-docs")).build(),
            HttpResponse.BodyHandlers.ofString());
        assertThat((String) JsonPath.read(contract.body(),
            "$.paths['/api/v1/places/search'].get.responses['200'].content['application/json'].schema['$ref']"))
            .isEqualTo("#/components/schemas/PlaceSearchResult");
    }

    @Test
    void migratesPostgisOnceInTheTestDatabase() {
        assertThat(jdbc.queryForObject("select current_database()", String.class)).isEqualTo("parkpredict_test");
        assertThat(jdbc.queryForObject("show server_encoding", String.class)).isEqualTo("UTF8");
        assertThat(jdbc.queryForObject("show timezone", String.class)).isEqualTo("UTC");
        assertThat(jdbc.queryForObject("select version()", String.class)).startsWith("PostgreSQL 18.");
        assertThat(jdbc.queryForObject("select PostGIS_Lib_Version()", String.class)).startsWith("3.7.");

        assertThat(flyway.migrate().migrationsExecuted).isZero();
        assertThat(jdbc.queryForList("""
            select script from parkpredict.flyway_schema_history where version = '1' and success
            """, String.class)).containsExactly("V1__enable_postgis.sql");
    }

    @Test
    void measuresWgs84PointsInMetersAndFindsPointsWithinTheRadius() {
        var result = jdbc.queryForMap("""
            with points as (
                select ST_SetSRID(ST_MakePoint(126.9780, 37.5665), 4326) as origin,
                       ST_SetSRID(ST_MakePoint(126.9790, 37.5665), 4326) as nearby
            )
            select ST_GeometryType(origin) as geometry_type,
                   ST_SRID(origin) as srid,
                   ST_Distance(origin::geography, nearby::geography) as distance_m,
                   ST_DWithin(origin::geography, nearby::geography, 100) as within_100_m,
                   ST_DWithin(origin::geography, nearby::geography, 50) as within_50_m
            from points
            """);

        assertThat(result).containsEntry("geometry_type", "ST_Point").containsEntry("srid", 4326)
            .containsEntry("within_100_m", true).containsEntry("within_50_m", false);
        assertThat((Double) result.get("distance_m")).isBetween(80.0, 100.0);
    }

    @Test
    void storesRedisDataWithTtlAndDeletesIt() {
        var key = "parkpredict:integration:" + UUID.randomUUID();
        try {
            redisTemplate.opsForValue().set(key, "ready", Duration.ofSeconds(30));
            assertThat(redisTemplate.opsForValue().get(key)).isEqualTo("ready");
            assertThat(redisTemplate.getExpire(key, TimeUnit.MILLISECONDS)).isBetween(1L, 30_000L);
        } finally {
            redisTemplate.delete(key);
        }
        assertThat(redisTemplate.hasKey(key)).isFalse();
    }

    @Test
    void reportsDatabaseAndRedisHealth() throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/actuator/health"))
            .timeout(Duration.ofSeconds(10))
            .build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            var health = JsonPath.parse(response.body());
            assertThat(health.<String>read("$.status")).isEqualTo("UP");
            assertThat(health.<String>read("$.components.db.status")).isEqualTo("UP");
            assertThat(health.<String>read("$.components.redis.status")).isEqualTo("UP");
        }
    }
}
