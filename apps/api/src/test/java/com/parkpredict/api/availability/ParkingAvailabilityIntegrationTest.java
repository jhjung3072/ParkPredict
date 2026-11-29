package com.parkpredict.api.availability;

import static com.parkpredict.api.availability.SeoulFacilityMatcherTest.ADDR;
import static com.parkpredict.api.availability.SeoulParkingSourceTest.JSON;
import static com.parkpredict.api.availability.SeoulParkingSourceTest.envelope;
import static com.parkpredict.api.availability.SeoulParkingSourceTest.liveRow;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.stream.IntStream;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"spring.data.redis.timeout=250ms", "spring.data.redis.connect-timeout=500ms"})
@ActiveProfiles("test")
@Testcontainers
class ParkingAvailabilityIntegrationTest {
    private static final String ROUTE = "/api/v1/parking-lots/availability/query";
    private static final UUID A = UUID.fromString("a1000000-0000-4000-8000-000000000001");
    private static final UUID B = UUID.fromString("a1000000-0000-4000-8000-000000000002");
    private static final DateTimeFormatter SOURCE_TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss")
        .withZone(ZoneId.of("Asia/Seoul"));
    private static final AtomicInteger CALLS = new AtomicInteger();
    private static volatile Function<String, String> replies = path -> envelope("GetParkingInfo", 1, row("42", Instant.now().minusSeconds(30)));
    private static HttpServer upstream;
    private static final java.util.concurrent.ExecutorService SERVERS = Executors.newVirtualThreadPerTaskExecutor();

    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres")).withDatabaseName("parking_availability_test");

    @Container @ServiceConnection(name = "redis")
    static final GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse(
        "redis@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed")).withExposedPorts(6379);

    @TestConfiguration(proxyBeanMethods = false)
    static class SourceConfig {
        @Bean @Primary
        SeoulParkingSource fixtureSource(ObjectMapper json, AvailabilityPolicy policy) throws Exception {
            upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            upstream.setExecutor(SERVERS);
            upstream.createContext("/", exchange -> {
                CALLS.incrementAndGet();
                var output = replies.apply(exchange.getRequestURI().getPath()).getBytes(StandardCharsets.UTF_8);
                try (exchange) {
                    exchange.sendResponseHeaders(200, output.length);
                    exchange.getResponseBody().write(output);
                }
            });
            upstream.start();
            return new SeoulParkingSource(URI.create("http://127.0.0.1:" + upstream.getAddress().getPort()), "fixture", "fixture",
                json, policy, Clock.systemUTC());
        }
    }

    @Autowired JdbcTemplate jdbc;
    @MockitoSpyBean NamedParameterJdbcTemplate named;
    @Autowired StringRedisTemplate commands;
    @Autowired SeoulMappingRepository links;
    @Autowired TsMappingRepository tsLinks;
    @Autowired AvailabilitySnapshotCache cache;
    @Autowired AvailabilitySnapshotService snapshots;
    @Autowired SeoulParkingSource source;
    @Autowired AvailabilityPolicy policy;
    @LocalServerPort int port;

    @AfterAll
    static void stopHttp() {
        if (upstream != null) upstream.stop(0);
        SERVERS.shutdownNow();
    }

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE parkpredict.ts_parking_mapping, parkpredict.parking_source_mapping, parkpredict.parking_lot, parkpredict.import_run");
        jdbc.update("""
            INSERT INTO parkpredict.parking_lot
             (id, source_code, external_id, name, lot_address, ownership, lot_type, total_spaces, location_status)
            VALUES (?,?,?,'시민 공영주차장',?,'PUBLIC','OFF_STREET',42,'MISSING'),
                   (?,?,?,'두번째 공영주차장',?,'PUBLIC','OFF_STREET',42,'MISSING')
            """, A, "kr-standard-15012896", "fixture-1", "서울특별시 " + ADDR,
                B, "kr-standard-15012896", "fixture-2", "서울특별시 " + ADDR);
        commands.delete(List.of(AvailabilitySnapshotCache.SNAPSHOT, AvailabilitySnapshotCache.LOCK, AvailabilitySnapshotCache.THROTTLE));
        CALLS.set(0);
        replies = path -> envelope("GetParkingInfo", 1, row("42", Instant.now().minusSeconds(30)));
    }

    @Test
    void mapsBothProvidersInBatchesAndUnlinkedSkipsRedisAndProvider() throws Exception {
        clearInvocations(named);
        var response = post(JSON.writeValueAsString(Map.of("ids", List.of(A, B, A))), 200);
        assertThat(response.path("items").size()).isEqualTo(2);
        assertThat(response.at("/items/0/status").asString()).isEqualTo("UNLINKED");
        assertThat(response.at("/items/0/availableSpaces").isNull()).isTrue();
        assertThat(CALLS).hasValue(0);
        assertThat(commands.hasKey(AvailabilitySnapshotCache.SNAPSHOT)).isFalse();
        verify(named, times(2)).query(anyString(), anyMap(), org.mockito.ArgumentMatchers.<RowMapper<SeoulMappingRepository.Link>>any());
        var bad = post("{\"ids\":[null,\"1-1-1-1-1\"]}", 400);
        assertThat(bad.path("code").asString()).isEqualTo("INVALID_REQUEST");
        assertThat(post("{\"ids\":[]}", 400).path("code").asString()).isEqualTo("INVALID_REQUEST");
        var many = Collections.nCopies(301, A);
        post(JSON.writeValueAsString(Map.of("ids", many)), 400);
        post("{broken", 400);
    }

    @Test
    void mappingIsIdempotentRejectsConflictsAndStopsServingChangedCatalogRows() throws Exception {
        var match = link();
        assertThat(links.apply(List.of(match), Instant.now())).isEqualTo(new SeoulMappingRepository.WriteCounts(0, 1, 0));
        var different = new SeoulMappingRepository.Match(links.nationalCandidates().stream().filter(n -> n.id().equals(B)).findFirst().orElseThrow(),
            match.live(), "EXACT_ADDRESS");
        assertThat(links.apply(List.of(different), Instant.now())).isEqualTo(new SeoulMappingRepository.WriteCounts(0, 0, 1));
        var miss = requestA();
        assertThat(miss.path("cache").asString()).isEqualTo("REFRESHED");
        assertThat(miss.at("/items/0/status").asString()).isEqualTo("FULL");
        assertThat(miss.at("/items/0/availableSpaces").asInt()).isZero();
        assertThat(miss.at("/items/0/occupancyRate").asDouble()).isEqualTo(1.0);
        assertThat(requestA().path("cache").asString()).isEqualTo("HIT");
        assertThat(CALLS).hasValue(1);
        jdbc.update("UPDATE parkpredict.parking_lot SET total_spaces = 43 WHERE id = ?", A);
        assertThat(requestA().at("/items/0/status").asString()).isEqualTo("UNLINKED");
        assertThat(CALLS).hasValue(1);
    }

    @Test
    void tsReportIsSeparateAndFreshSeoulWinsEvenIfTsRefreshFails() throws Exception {
        var lot = tsLinks.national().stream().filter(row -> row.id().equals(A)).findFirst().orElseThrow();
        var match = new TsFacilityMatcher.Match(lot, "ts-fixture");
        assertThat(tsLinks.save(List.of(match), false)).isEqualTo(new SeoulMappingRepository.WriteCounts(0, 0, 0));
        assertThat(tsLinks.save(List.of(match), true)).isEqualTo(new SeoulMappingRepository.WriteCounts(1, 0, 0));
        assertThat(tsLinks.save(List.of(match), true)).isEqualTo(new SeoulMappingRepository.WriteCounts(0, 1, 0));
        var tsCache = cache.forTs();
        assertThat(tsCache.tryLock("ts-owner", policy.lockFor())).isTrue();
        assertThat(tsCache.publish("other-owner", new SeoulRow.Snapshot(Instant.now(), Map.of(), null,
            Map.of("ts-fixture", new TsParkingSource.Live(42, 0))), policy.retainFor())).isFalse();
        assertThat(tsCache.publish("ts-owner", new SeoulRow.Snapshot(Instant.now(), Map.of(), null,
            Map.of("ts-fixture", new TsParkingSource.Live(42, 0))), policy.retainFor())).isTrue();
        var item = requestA().path("items").get(0);
        assertThat(item.path("status").asString()).isEqualTo("REPORTED");
        assertThat(item.path("reportedAvailableSpaces").asInt()).isZero();
        assertThat(item.path("availableSpaces").isNull()).isTrue();
        assertThat(item.path("observedAt").isNull()).isTrue();
        assertThat(cache.read().snapshot()).isNull();
        commands.delete("parkpredict:availability:ts:v1:snapshot");
        assertThat(tsCache.tryLock("ts-error", policy.lockFor())).isTrue();
        assertThat(tsCache.fail("ts-error", AvailabilityResponse.Issue.SOURCE_AUTH, policy.retryAfterFailure())).isTrue();
        link();
        assertThat(requestA().at("/items/0/status").asString()).isEqualTo("FULL");
        commands.delete("parkpredict:availability:ts:v1:retry-after");
    }

    @Test
    void siteFreshnessAndBadCountsAreIndependentOfCacheTtl() throws Exception {
        link();
        var now = Instant.now();
        seedSnapshot(now, row("12", now.minusSeconds(11 * 60)));
        var stale = requestA();
        assertThat(stale.path("cache").asString()).isEqualTo("HIT");
        assertThat(stale.at("/items/0/status").asString()).isEqualTo("STALE");
        assertThat(stale.at("/items/0/availableSpaces").isNull()).isTrue();
        assertThat(stale.at("/items/0/occupiedSpaces").asInt()).isEqualTo(12);
        for (var invalid : List.of(row("43", now.minusSeconds(120)), row("-1", now.minusSeconds(120)),
            row("null", now.minusSeconds(120)), row("0", now.plusSeconds(120)), row("0", now.minusSeconds(960)),
            row("0", now.minusSeconds(120)).replace("11:59:00", "not-a-time").replace("NOW_PRK_VHCL_UPDT_TM", "invalid"),
            row("0", now.minusSeconds(120)).replace("\"PRK_STTS_YN\":\"1\"", "\"PRK_STTS_YN\":\"0\""))) {
            seedSnapshot(now, invalid);
            var item = requestA().path("items").get(0);
            assertThat(item.path("status").asString()).isEqualTo("UNKNOWN");
            assertThat(item.path("availableSpaces").isNull()).isTrue();
        }
        assertThat(CALLS).hasValue(0);
    }

    @Test
    void protectsSnapshotWhenSecondPageIsMissingAndRecoversAfterCooldown() throws Exception {
        link();
        var time = Instant.now();
        seedSnapshot(time.minusSeconds(330), row("7", time.minusSeconds(360)));
        var past = cache.read().snapshot();
        var first = IntStream.rangeClosed(1, 1000).mapToObj(i -> liveRow(i, "10")).collect(java.util.stream.Collectors.joining(","));
        replies = path -> path.contains("/1001/") ? envelope("GetParkingInfo", 1001, "") : envelope("GetParkingInfo", 1001, first);
        var stale = requestA();
        assertThat(stale.path("issue").asString()).isEqualTo("INCOMPLETE_SNAPSHOT");
        assertThat(stale.at("/items/0/status").asString()).isEqualTo("STALE");
        assertThat(cache.read().snapshot()).isEqualTo(past);
        assertThat(requestA().path("cache").asString()).isEqualTo("STALE");
        assertThat(CALLS).hasValue(2);
        commands.delete(AvailabilitySnapshotCache.THROTTLE);
        replies = path -> envelope("GetParkingInfo", 1, row("3", Instant.now().minusSeconds(30)));
        assertThat(requestA().at("/items/0/status").asString()).isEqualTo("AVAILABLE");
        assertThat(CALLS).hasValue(3);
    }

    @Test
    void replacesUnreadableCacheUnderLeaseAndNeverReturnsItsValues() throws Exception {
        link();
        commands.opsForValue().set(AvailabilitySnapshotCache.SNAPSHOT, "{bad", Duration.ofSeconds(30));
        assertThat(cache.read().corrupt()).isTrue();
        assertThat(requestA().path("cache").asString()).isEqualTo("REFRESHED");
        assertThat(cache.read().corrupt()).isFalse();
        assertThat(CALLS).hasValue(1);
    }

    @Test
    void redisLeasePreventsLateOwnersFromDeletingOrOverwritingNewSnapshot() throws Exception {
        var old = "old-owner";
        var next = "new-owner";
        assertThat(cache.tryLock(old, Duration.ofMillis(75))).isTrue();
        long deadline = System.nanoTime() + Duration.ofSeconds(2).toNanos();
        while (!cache.tryLock(next, Duration.ofSeconds(2)) && System.nanoTime() < deadline) Thread.sleep(Duration.ofMillis(10));
        assertThat(commands.opsForValue().get(AvailabilitySnapshotCache.LOCK)).isEqualTo(next);
        var sample = snapshot(Instant.now(), row("3", Instant.now().minusSeconds(30)));
        assertThat(cache.release(old)).isFalse();
        assertThat(cache.publish(old, sample, Duration.ofSeconds(2))).isFalse();
        assertThat(cache.fail(old, AvailabilityResponse.Issue.SOURCE_AUTH, Duration.ofSeconds(2))).isFalse();
        assertThat(cache.publish(next, sample, Duration.ofSeconds(2))).isTrue();
        var cached = cache.read().snapshot();
        assertThat(cached.rows()).isEqualTo(sample.rows());
        assertThat(cached.fetchedAt()).isEqualTo(sample.fetchedAt());
        assertThat(cached.cachedAt()).isAfterOrEqualTo(sample.fetchedAt());
        assertThat(commands.hasKey(AvailabilitySnapshotCache.LOCK)).isFalse();
    }

    @Test
    void sharesRefreshAcrossIndependentCoordinatorsOnRedisAndHandlesPhysicalExpiry() throws Exception {
        var parallel = new AvailabilitySnapshotService(cache, source, policy, Clock.systemUTC());
        replies = path -> {
            try { Thread.sleep(Duration.ofMillis(180)); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            return envelope("GetParkingInfo", 1, row("10", Instant.now().minusSeconds(30)));
        };
        var start = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var results = IntStream.range(0, 24).mapToObj(i -> executor.submit(() -> {
                start.await();
                return (i % 2 == 0 ? snapshots : parallel).get();
            })).toList();
            start.countDown();
            for (var future : results) assertThat(future.get(4, TimeUnit.SECONDS).snapshot()).isNotNull();
        }
        assertThat(CALLS).hasValue(1);
        commands.expire(AvailabilitySnapshotCache.SNAPSHOT, Duration.ofMillis(50));
        long deadline = System.nanoTime() + Duration.ofSeconds(2).toNanos();
        while (Boolean.TRUE.equals(commands.hasKey(AvailabilitySnapshotCache.SNAPSHOT)) && System.nanoTime() < deadline) Thread.sleep(Duration.ofMillis(10));
        assertThat(snapshots.get().cache()).isEqualTo(AvailabilityResponse.Cache.REFRESHED);
        assertThat(CALLS).hasValue(2);
    }

    @Test
    void unavailableRedisFailsClosedWithoutBreakingCatalog() throws Exception {
        link();
        redis.execInContainer("redis-cli", "CLIENT", "PAUSE", "800", "ALL");
        try {
            var body = requestA();
            assertThat(body.path("issue").asString()).isEqualTo("REDIS_UNAVAILABLE");
            assertThat(body.at("/items/0/status").asString()).isEqualTo("ERROR");
            try (var client = HttpClient.newHttpClient()) {
                var catalog = client.send(HttpRequest.newBuilder(uri("/api/v1/parking-lots?limit=20")).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
                assertThat(catalog.statusCode()).isEqualTo(200);
                assertThat(JSON.readTree(catalog.body()).path("items").size()).isEqualTo(2);
            }
            assertThat(CALLS).hasValue(0);
        } finally {
            redis.execInContainer("redis-cli", "CLIENT", "UNPAUSE");
        }
    }

    @Test
    void recommendationReadsOnlyCachedAvailabilityAndSurvivesRedisFailure() throws Exception {
        link();
        jdbc.update("""
            UPDATE parkpredict.parking_lot SET location=ST_SetSRID(ST_MakePoint(126.978,37.56),4326),
             location_status='VALID',fee_type='FREE',
             operating_hours='{"days":["평일","토요일","공휴일"],"weekdayOpen":"00:00","weekdayClose":"23:59","saturdayOpen":"00:00","saturdayClose":"23:59","holidayOpen":"00:00","holidayClose":"23:59"}'
            WHERE id=?
            """, B);
        var body = JSON.writeValueAsString(Map.of("ids", List.of(A, B, B), "mode", "BALANCED",
            "destination", Map.of("longitude", 126.978, "latitude", 37.56), "radiusMeters", 1000,
            "arrivalAt", "2026-12-01T11:00:00+09:00", "durationMinutes", 60));
        var route = "/api/v1/parking-lots/recommendations/query";
        clearInvocations(named);
        var result = post(route, body, 200);
        assertThat(result.path("evaluatedCount").asInt()).isEqualTo(2);
        assertThat(result.path("rankedCount").asInt()).isEqualTo(1);
        assertThat(result.path("excludedCount").asInt()).isEqualTo(1);
        assertThat(result.at("/groups/0/items/0/facility/distanceM").asDouble()).isZero();
        assertThat(result.at("/groups/0/items/0/fee/amountWon").asInt()).isZero();
        assertThat(result.path("usesFreshAvailability").asBoolean()).isFalse();
        verify(named, times(3)).query(anyString(), anyMap(), org.mockito.ArgumentMatchers.<RowMapper<Object>>any());
        assertThat(CALLS).hasValue(0);
        assertThat(commands.hasKey(AvailabilitySnapshotCache.SNAPSHOT)).isFalse();
        post(route, body.replace("\"durationMinutes\":60", "\"durationMinutes\":60.5"), 400);
        redis.execInContainer("redis-cli", "CLIENT", "PAUSE", "800", "ALL");
        try {
            var degraded = post(route, body, 200);
            assertThat(degraded.path("availabilityIssue").asString()).isEqualTo("REDIS_UNAVAILABLE");
            assertThat(degraded.path("rankedCount").asInt()).isEqualTo(1);
            assertThat(CALLS).hasValue(0);
        } finally {
            redis.execInContainer("redis-cli", "CLIENT", "UNPAUSE");
        }
    }

    private SeoulMappingRepository.Match link() {
        var local = SeoulFacilityMatcherTest.guide("177777", 0.0, 0.0);
        var live = SeoulRow.read(JSON.readTree(row("42", Instant.now().minusSeconds(30))), true);
        var assessment = SeoulFacilityMatcher.assess(Map.of(local.code(), local), List.of(live), links.nationalCandidates());
        assertThat(assessment.accepted()).hasSize(1);
        var match = assessment.accepted().getFirst();
        assertThat(links.apply(List.of(match), Instant.now())).isEqualTo(new SeoulMappingRepository.WriteCounts(1, 0, 0));
        return match;
    }

    private void seedSnapshot(Instant fetchedAt, String json) {
        assertThat(cache.tryLock("seed", Duration.ofSeconds(1))).isTrue();
        assertThat(cache.publish("seed", snapshot(fetchedAt, json), Duration.ofMinutes(15))).isTrue();
    }

    private static SeoulRow.Snapshot snapshot(Instant fetchedAt, String json) {
        var row = SeoulRow.read(JSON.readTree(json), true);
        return new SeoulRow.Snapshot(fetchedAt, Map.of(row.code(), row));
    }

    private static String row(String occupied, Instant time) {
        return liveRow(177777, occupied).replace("2026-11-29 11:59:00", SOURCE_TIME.format(time));
    }

    private JsonNode requestA() throws Exception { return post(JSON.writeValueAsString(Map.of("ids", List.of(A))), 200); }
    private URI uri(String path) { return URI.create("http://127.0.0.1:" + port + path); }

    private JsonNode post(String body, int status) throws Exception {
        return post(ROUTE, body, status);
    }

    private JsonNode post(String route, String body, int status) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(HttpRequest.newBuilder(uri(route)).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(response.body()).isEqualTo(status);
            if (status == 200) assertThat(response.headers().firstValue("Cache-Control")).contains("no-store");
            return JSON.readTree(response.body());
        }
    }
}
