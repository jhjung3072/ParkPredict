package com.parkpredict.api.availability;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import com.parkpredict.api.ParkPredictApiApplication;
import com.sun.net.httpserver.HttpServer;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

public final class AvailabilityBenchmark {
    private static final String API = "/api/v1/parking-lots/availability/query";
    private static final String DIRECT = "/bench/direct";
    private static final List<String> KEYS = List.of(AvailabilitySnapshotCache.SNAPSHOT, AvailabilitySnapshotCache.LOCK,
        AvailabilitySnapshotCache.THROTTLE);
    private static final int SIZE = 100;
    private static final long SOURCE_DELAY_MS = 65;
    private static final int REPEATS = 3;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss").withZone(ZoneId.of("Asia/Seoul"));
    private final AtomicInteger sourceCalls = new AtomicInteger();
    private final AtomicInteger mode = new AtomicInteger();
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final String single = request(List.of(id(1)));
    private final GenericContainer<?> redis;

    private AvailabilityBenchmark(GenericContainer<?> redis) { this.redis = redis; }

    public static void main(String[] args) throws Exception {
        if (args.length > 0 && args[0].equals("worker")) {
            worker(args);
            return;
        }
        var artifacts = Path.of(args[0]).toAbsolutePath();
        Files.createDirectories(artifacts.getParent());
        try (var pg = new PostgreSQLContainer(DockerImageName.parse(
                "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
            ).asCompatibleSubstituteFor("postgres"));
             var redis = new GenericContainer<>(DockerImageName.parse(
                 "redis@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed")).withExposedPorts(6379);
             var sessions = Executors.newVirtualThreadPerTaskExecutor()) {
            pg.start();
            redis.start();
            var benchmark = new AvailabilityBenchmark(redis);
            var upstream = benchmark.listen(sessions);
            try (var left = startWorker(pg, redis, upstream, sessions); var right = startWorker(pg, redis, upstream, sessions)) {
                benchmark.seed(pg);
                var data = benchmark.measure(left, right);
                Files.writeString(artifacts, JSON.writerWithDefaultPrettyPrinter().writeValueAsString(data) + "\n");
                System.out.println("AVAILABILITY_BENCHMARK saved");
            } finally {
                upstream.stop(0);
                benchmark.client.close();
            }
        }
    }

    private Map<String, Object> measure(Worker left, Worker right) throws Exception {
        send(left, API, single);
        send(right, API, single);
        send(left, DIRECT, single);
        var sequential = new ArrayList<Map<String, Object>>();
        for (var endpoint : List.of(DIRECT, API)) {
            var before = capture(left, right);
            var timings = new ArrayList<Sample>();
            for (int i = 0; i < 20; i++) timings.add(send(left, endpoint, single));
            sequential.add(summary(endpoint, 20, before, capture(left, right), timings));
        }
        var batches = new ArrayList<Map<String, Object>>();
        for (var count : List.of(1, SIZE)) {
            var before = capture(left, right);
            var ids = IntStream.rangeClosed(1, SIZE).mapToObj(AvailabilityBenchmark::id).toList();
            var samples = new ArrayList<Sample>();
            if (count == 1) {
                for (var id : ids) samples.add(send(left, API, request(List.of(id))));
            } else {
                samples.add(send(left, API, request(ids)));
            }
            batches.add(summary(count == 1 ? "individual" : "batch", samples.size(), before, capture(left, right), samples));
        }
        var concurrent = new ArrayList<Map<String, Object>>();
        for (var count : List.of(10, 50, 100)) {
            for (var endpoint : List.of(DIRECT, API)) {
                for (int rep = 0; rep < REPEATS; rep++) {
                    reset();
                    var before = capture(left, right);
                    var gate = new CountDownLatch(1);
                    long started;
                    try (var requests = Executors.newVirtualThreadPerTaskExecutor()) {
                        var work = IntStream.range(0, count).mapToObj(i -> requests.submit(() -> {
                            gate.await();
                            return send(i % 2 == 0 ? left : right, endpoint, single);
                        })).toList();
                        started = System.nanoTime();
                        gate.countDown();
                        var results = new ArrayList<Sample>();
                        for (var job : work) results.add(job.get(12, TimeUnit.SECONDS));
                        var wallMs = ms(System.nanoTime() - started);
                        var report = summary(endpoint, count, before, capture(left, right), results);
                        report.put("rep", rep);
                        report.put("wallMs", wallMs);
                        concurrent.add(report);
                    }
                }
            }
        }
        var failures = new LinkedHashMap<String, Object>();
        reset();
        var stable = send(left, API, single);
        var snapshot = redis.execInContainer("redis-cli", "--raw", "GET", AvailabilitySnapshotCache.SNAPSHOT).getStdout().strip();
        var decoded = JSON.readValue(snapshot, SeoulRow.Snapshot.class);
        var aged = new SeoulRow.Snapshot(Instant.now().minus(Duration.ofMinutes(6)), decoded.rows(), decoded.cachedAt());
        redis.execInContainer("redis-cli", "SET", AvailabilitySnapshotCache.SNAPSHOT, JSON.writeValueAsString(aged), "PX", "900000");
        var cachedAged = redis.execInContainer("redis-cli", "--raw", "GET", AvailabilitySnapshotCache.SNAPSHOT).getStdout().strip();
        mode.set(1);
        var partial = send(left, API, single);
        failures.put("partialPage", Map.of("sample", partial, "oldSnapshotProtected",
            cachedAged.equals(redis.execInContainer("redis-cli", "--raw", "GET", AvailabilitySnapshotCache.SNAPSHOT).getStdout().strip())));
        mode.set(2);
        reset();
        var timeout = send(left, API, single);
        failures.put("sourceTimeout", timeout);
        mode.set(0);
        reset();
        send(left, "/bench/lease", single);
        left.process().destroyForcibly().waitFor(4, TimeUnit.SECONDS);
        var during = send(right, API, single);
        var until = System.nanoTime() + Duration.ofSeconds(6).toNanos();
        var after = during;
        while (!after.cache().equals("REFRESHED") && System.nanoTime() < until) after = send(right, API, single);
        failures.put("leaseOwnerKilled", List.of(during, after));
        var warm = new ArrayList<Double>();
        var wire = new ArrayList<Double>();
        for (int i = 0; i < 25; i++) {
            long now = System.nanoTime();
            JSON.readValue(JSON.writeValueAsString(decoded), SeoulRow.Snapshot.class);
            warm.add(ms(System.nanoTime() - now));
        }
        for (int i = 0; i < 20; i++) wire.add(getDouble(right, "/bench/cache-read"));
        var beforeOutage = sourceCalls.get();
        redis.stop();
        var unavailable = send(right, API, single);
        var catalog = client.send(HttpRequest.newBuilder(right.url("/api/v1/parking-lots?limit=20")).GET().build(),
            HttpResponse.BodyHandlers.discarding());
        failures.put("redisStopped", Map.of("sample", unavailable, "sourceCalls", sourceCalls.get() - beforeOutage, "catalogHttp", catalog.statusCode()));
        if (!"REDIS_UNAVAILABLE".equals(unavailable.issue()) || catalog.statusCode() != 200 || !"REFRESHED".equals(after.cache())
            || !"REFRESH_BUSY".equals(during.issue()) || !"SOURCE_TIMEOUT".equals(timeout.issue()) || !"INCOMPLETE_SNAPSHOT".equals(partial.issue())
            || stable.status() != 200 || concurrent.stream().filter(report -> API.equals(report.get("endpoint")))
                .anyMatch(report -> !Integer.valueOf(1).equals(report.get("source")))) {
            throw new IllegalStateException("Benchmark invariants failed: " + JSON.writeValueAsString(failures));
        }
        return Map.of("mockDelayMs", SOURCE_DELAY_MS, "repeats", REPEATS, "fixtures", SIZE,
            "workerPids", List.of(left.process().pid(), right.process().pid()), "sequential", sequential, "batches", batches,
            "concurrent", concurrent, "failures", failures, "jsonRoundTripMs", median(warm), "redisReadAndDecodeMs", median(wire));
    }

    private HttpServer listen(java.util.concurrent.ExecutorService sessions) throws Exception {
        var http = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        http.setExecutor(sessions);
        http.createContext("/", exchange -> {
            sourceCalls.incrementAndGet();
            var current = mode.get();
            try (exchange) {
                Thread.sleep(Duration.ofMillis(current == 2 ? 2900 : SOURCE_DELAY_MS));
                var observed = TIME.format(Instant.now().minusSeconds(60));
                boolean partial = current == 1;
                var entries = partial && exchange.getRequestURI().getPath().contains("/1001/") ? ""
                    : IntStream.rangeClosed(1, partial ? 1000 : SIZE).mapToObj(i -> """
                        {"PKLT_CD":"%d","PKLT_NM":"시험 주차장 %d","ADDR":"중구 시험동 %d","PKLT_TYPE":"NW",
                         "TPKCT":40,"PRK_STTS_YN":"1","NOW_PRK_VHCL_CNT":10,"NOW_PRK_VHCL_UPDT_TM":"%s"}
                        """.formatted(i, i, i, observed)).collect(Collectors.joining(","));
                var bytes = SeoulParkingSourceTest.envelope("GetParkingInfo", partial ? 1001 : SIZE, entries).getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            } catch (java.io.IOException ignored) {
                // 시간 초과 실험의 요청이 먼저 닫힌다.
            }
        });
        http.start();
        return http;
    }

    private void seed(PostgreSQLContainer pg) throws Exception {
        try (var connection = DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
             var insert = connection.prepareStatement("""
                 INSERT INTO parkpredict.parking_lot(id,source_code,external_id,name,lot_address,ownership,lot_type,total_spaces,location_status)
                 VALUES (?,'kr-standard-15012896',?,?,?,'PUBLIC','OFF_STREET',40,'MISSING')
                 """); var link = connection.prepareStatement("""
                 INSERT INTO parkpredict.parking_source_mapping(parking_lot_id,guide_code,live_code,catalog_fingerprint,seoul_name,
                     seoul_address,seoul_type,seoul_total_spaces,verification_method,verified_at)
                 SELECT l.id,l.external_id,l.external_id,
                     md5(jsonb_build_array(l.name,l.road_address,l.lot_address,l.ownership,l.lot_type,l.total_spaces,ST_AsEWKB(l.location))::text),
                     l.name,l.lot_address,'NW',l.total_spaces,'EXACT_ADDRESS',now()
                 FROM parkpredict.parking_lot l
                 """)) {
            for (int i = 1; i <= SIZE; i++) {
                insert.setObject(1, UUID.fromString(id(i)));
                insert.setString(2, String.valueOf(i));
                insert.setString(3, "시험 주차장 " + i);
                insert.setString(4, "중구 시험동 " + i);
                insert.addBatch();
            }
            insert.executeBatch();
            link.executeUpdate();
        }
    }

    private static Worker startWorker(PostgreSQLContainer pg, GenericContainer<?> redis, HttpServer http,
                                      java.util.concurrent.ExecutorService tasks) throws Exception {
        var launch = Path.of(System.getProperty("java.home"), "bin", "java").toString();
        var argumentFile = Files.createTempFile("parkpredict-availability-bench-", ".args");
        var command = List.of("-Xmx256m", "-cp", System.getProperty("java.class.path"), AvailabilityBenchmark.class.getName(),
            "worker", pg.getJdbcUrl(), pg.getUsername(), pg.getPassword(), redis.getHost(), redis.getMappedPort(6379).toString(),
            "http://127.0.0.1:" + http.getAddress().getPort());
        Files.writeString(argumentFile, command.stream().map(value -> "\"" + value.replace("\\", "/") + "\"").collect(Collectors.joining("\n")));
        var process = new ProcessBuilder(launch, "@" + argumentFile).redirectErrorStream(true).start();
        var status = tasks.submit(() -> {
            try (var output = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = output.readLine()) != null) {
                    if (line.startsWith("BENCH_WORKER_PORT=")) return Integer.parseInt(line.substring(line.indexOf('=') + 1));
                }
            }
            throw new IllegalStateException("Benchmark worker exited before readiness");
        });
        try {
            return new Worker(process, status.get(30, TimeUnit.SECONDS));
        } catch (Exception error) {
            process.destroyForcibly();
            throw error;
        } finally {
            Files.deleteIfExists(argumentFile);
        }
    }

    private static void worker(String[] args) {
        System.setProperty("parkpredict.bench.origin", args[6]);
        var app = new SpringApplicationBuilder(ParkPredictApiApplication.class, WorkerConfig.class).profiles("test")
            .logStartupInfo(false).bannerMode(org.springframework.boot.Banner.Mode.OFF).run("--server.address=127.0.0.1",
                "--server.port=0", "--logging.level.root=OFF", "--debug=false", "--trace=false",
                "--spring.datasource.url=" + args[1], "--spring.datasource.username=" + args[2],
                "--spring.datasource.password=" + args[3], "--spring.data.redis.host=" + args[4],
                "--spring.data.redis.port=" + args[5], "--spring.data.redis.timeout=250ms", "--spring.data.redis.connect-timeout=500ms");
        System.out.println("BENCH_WORKER_PORT=" + ((ServletWebServerApplicationContext) app).getWebServer().getPort());
    }

    private Counters capture(Worker left, Worker right) throws Exception {
        long sql = (long) (getDouble(left, "/bench/sql") + getDouble(right, "/bench/sql"));
        var text = redis.execInContainer("redis-cli", "INFO", "commandstats").getStdout();
        var commands = new LinkedHashMap<String, Long>();
        for (var name : List.of("get", "set", "eval", "evalsha", "psetex", "del")) {
            var match = java.util.regex.Pattern.compile("cmdstat_" + name + ":calls=(\\d+)").matcher(text);
            commands.put(name, match.find() ? Long.parseLong(match.group(1)) : 0L);
        }
        return new Counters(sourceCalls.get(), sql, commands);
    }

    private void reset() throws Exception {
        redis.execInContainer("redis-cli", "DEL", KEYS.get(0), KEYS.get(1), KEYS.get(2));
    }

    private static Map<String, Object> summary(String endpoint, int n, Counters start, Counters end, List<Sample> results) {
        var elapsed = results.stream().map(Sample::ms).sorted().toList();
        var commands = new LinkedHashMap<String, Long>();
        end.redis().forEach((key, value) -> commands.put(key, value - start.redis().getOrDefault(key, 0L)));
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("endpoint", endpoint);
        map.put("requests", n);
        map.put("source", end.source() - start.source());
        map.put("sql", end.sql() - start.sql());
        map.put("redisCommands", commands);
        map.put("success", results.stream().filter(r -> r.status() == 200 && r.issue().isEmpty()).count());
        map.put("failure", results.stream().filter(r -> r.status() != 200 || !r.issue().isEmpty()).count());
        map.put("responsesFromRefresh", results.stream().filter(r -> r.cache().equals("REFRESHED")).count());
        map.put("busy", results.stream().filter(r -> r.issue().equals("REFRESH_BUSY")).count());
        map.put("medianMs", median(elapsed));
        if (n >= 20) map.put("p95Ms", elapsed.get((int) Math.ceil(n * .95) - 1));
        map.put("bytes", results.stream().mapToLong(Sample::bytes).sum());
        return map;
    }

    private Sample send(Worker worker, String endpoint, String data) throws Exception {
        long start = System.nanoTime();
        var response = client.send(HttpRequest.newBuilder(worker.url(endpoint)).header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(12)).POST(HttpRequest.BodyPublishers.ofString(data)).build(), HttpResponse.BodyHandlers.ofByteArray());
        var milliseconds = ms(System.nanoTime() - start);
        var json = JSON.readTree(response.body());
        return new Sample(response.statusCode(), json.path("issue").asString(""), json.path("cache").asString(""),
            response.body().length, milliseconds);
    }

    private double getDouble(Worker worker, String endpoint) throws Exception {
        var response = client.send(HttpRequest.newBuilder(worker.url(endpoint)).timeout(Duration.ofSeconds(3)).GET().build(),
            HttpResponse.BodyHandlers.ofString());
        return Double.parseDouble(response.body());
    }

    private static String id(int index) { return "a2000000-0000-4000-8000-%012d".formatted(index); }
    private static String request(List<String> ids) { return JSON.writeValueAsString(Map.of("ids", ids)); }
    private static double ms(long ns) { return Math.round(ns / 10_000d) / 100d; }
    private static double median(List<Double> values) {
        var sorted = values.stream().sorted().toList();
        int middle = sorted.size() / 2;
        return sorted.size() % 2 == 1 ? sorted.get(middle) : (sorted.get(middle - 1) + sorted.get(middle)) / 2;
    }
    record Sample(int status, String issue, String cache, int bytes, double ms) {}
    record Counters(int source, long sql, Map<String, Long> redis) {}
    record Worker(Process process, int port) implements AutoCloseable {
        URI url(String path) { return URI.create("http://127.0.0.1:" + port + path); }
        @Override public void close() throws Exception { if (process.isAlive()) process.destroyForcibly().waitFor(4, TimeUnit.SECONDS); }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class WorkerConfig {
        @Bean @Primary
        SeoulParkingSource benchmarkSource(ObjectMapper json, AvailabilityPolicy policy) {
            return new SeoulParkingSource(URI.create(System.getProperty("parkpredict.bench.origin")), "fixture", "fixture",
                json, policy, Clock.systemUTC());
        }

        @Bean Counts jdbcCounts() { return new Counts(new AtomicInteger()); }

        @Bean @Primary
        NamedParameterJdbcTemplate benchmarkJdbc(JdbcTemplate jdbc, Counts counts) {
            return new NamedParameterJdbcTemplate(jdbc) {
                @Override
                public <T> List<T> query(String sql, Map<String, ?> parameters, RowMapper<T> rowMapper) {
                    counts.sql().incrementAndGet();
                    return super.query(sql, parameters, rowMapper);
                }
            };
        }

        @Bean
        BenchmarkRoutes routes(SeoulMappingRepository mappings, AvailabilitySnapshotCache cache, SeoulParkingSource source,
                               AvailabilityPolicy policy, Counts counts) {
            var direct = new AvailabilitySnapshotService(cache, source, policy, Clock.systemUTC()) {
                @Override Result get() { return new Result(source.realtime(), AvailabilityResponse.Cache.NONE, null); }
            };
            return new BenchmarkRoutes(new ParkingAvailabilityService(mappings, direct, policy, Clock.systemUTC()), cache, counts);
        }
    }

    record Counts(AtomicInteger sql) {}

    @TestComponent @RestController
    record BenchmarkRoutes(ParkingAvailabilityService direct, AvailabilitySnapshotCache cache, Counts counters) {
        @PostMapping(DIRECT) AvailabilityResponse direct(@RequestBody ParkingAvailabilityController.Request query) {
            return direct.query(query.ids().stream().map(UUID::fromString).toList());
        }
        @GetMapping("/bench/sql") int sql() { return counters.sql().get(); }
        @GetMapping("/bench/cache-read") double cacheRead() {
            long start = System.nanoTime();
            cache.read();
            return ms(System.nanoTime() - start);
        }
        @PostMapping("/bench/lease") Map<String, Boolean> hold() {
            return Map.of("locked", cache.tryLock("terminated-benchmark-owner", Duration.ofSeconds(3)));
        }
    }
}
