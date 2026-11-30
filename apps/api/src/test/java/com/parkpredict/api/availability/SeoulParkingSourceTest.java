package com.parkpredict.api.availability;

import static com.parkpredict.api.availability.AvailabilityResponse.Issue.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import com.parkpredict.api.observability.ExternalCallMetrics;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class SeoulParkingSourceTest {
    static final Instant NOW = Instant.parse("2026-11-29T03:00:00Z");
    static final JsonMapper JSON = JsonMapper.builder().build();
    static AvailabilityPolicy policy() {
        return new AvailabilityPolicy(Duration.ofMinutes(5), Duration.ofMinutes(10), Duration.ofMinutes(15),
            Duration.ofSeconds(12), Duration.ofMillis(1100), Duration.ofSeconds(30), Duration.ofSeconds(8), Duration.ofSeconds(2));
    }

    private HttpServer server;
    private ExecutorService executor;
    private URI uri;
    private final AtomicInteger calls = new AtomicInteger();

    @BeforeEach
    void bind() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        executor = Executors.newVirtualThreadPerTaskExecutor();
        server.setExecutor(executor);
        uri = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
        executor.shutdownNow();
    }

    @Test
    void readsBothOfficialServicesAndKoreanLocalTime() {
        listen(path -> path.contains("/GetParkInfo/") ?
            new Reply(200, envelope("GetParkInfo", 1, """
               {"PKLT_CD":177777,"PKLT_NM":"시민 공영주차장","ADDR":"중구 태평로1가 20-1","PKLT_KND":"NW","TPKCT":42,"LOT":127.01,"LAT":37.55}
               """)) : new Reply(200, envelope("GetParkingInfo", 1, liveRow(177777, "42"))));
        var source = source(policy());
        assertThat(source.guide().get("177777").longitude()).isEqualTo(127.01);
        var snapshot = source.realtime();
        assertThat(snapshot.fetchedAt()).isEqualTo(NOW);
        assertThat(snapshot.rows().get("177777").occupied()).isEqualTo(42);
        assertThat(snapshot.rows().get("177777").observedAt()).isEqualTo(NOW.minusSeconds(60));
        assertThat(calls).hasValue(2);
    }

    @ParameterizedTest
    @CsvSource({"401,INFO-100,SOURCE_AUTH","200,INFO-100,SOURCE_AUTH","429,IGNORED,SOURCE_LIMIT","200,ERROR-310,SOURCE_RESPONSE",
        "302,INFO-000,SOURCE_HTTP","200,INFO-200,INCOMPLETE_SNAPSHOT","200,ERROR-500,SOURCE_HTTP"})
    void recognizesSourceFailureWithoutLeakingBodyOrCredentials(int status, String code, AvailabilityResponse.Issue expected) {
        listen(path -> new Reply(status, "{\"RESULT\":{\"CODE\":\"" + code + "\",\"MESSAGE\":\"server-secret\"}}"));
        var failure = catchThrowableOfType(() -> source(policy()).realtime(), SeoulParkingSource.Failure.class);
        assertThat(failure.issue).isEqualTo(expected);
        assertThat(failure.getMessage()).doesNotContain("server-secret", "fixture");
        assertThat(calls).hasValue(code.equals("ERROR-500") ? 2 : 1);
    }

    @Test
    void timeoutsRetryOnceAndNonTlsRuntimeOriginIsRejected() {
        listen(path -> {
            try { Thread.sleep(Duration.ofMillis(450)); }
            catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
            return new Reply(200, envelope("GetParkingInfo", 1, liveRow(177777, "10")));
        });
        var defaults = policy();
        var quick = new AvailabilityPolicy(defaults.refreshAfter(), defaults.freshFor(), defaults.retainFor(),
            defaults.lockFor(), defaults.waitForRefresh(), defaults.retryAfterFailure(),
            defaults.sourceBudget(), Duration.ofMillis(140));
        assertThat(catchThrowableOfType(() -> source(quick).realtime(), SeoulParkingSource.Failure.class).issue)
            .isEqualTo(SOURCE_TIMEOUT);
        assertThat(calls.get()).isBetween(1, 2);
        var runtime = new SeoulParkingSource("http://openapi.seoul.go.kr:8088", "fixture", "fixture", JSON, policy(),
            ExternalCallMetrics.UNOBSERVED);
        assertThat(catchThrowableOfType(runtime::realtime, SeoulParkingSource.Failure.class).issue).isEqualTo(SOURCE_UNCONFIGURED);
    }

    @Test
    void combinesAllPagesAndRejectsIdentityDuplicatesAndChangedTotal() {
        var first = IntStream.rangeClosed(1, 1000).mapToObj(i -> liveRow(i, "0")).collect(Collectors.joining(","));
        listen(path -> path.contains("/1001/") ? new Reply(200, envelope("GetParkingInfo", 1001, liveRow(1001, "5")))
            : new Reply(200, envelope("GetParkingInfo", 1001, first)));
        assertThat(source(policy()).realtime().rows()).hasSize(1001);
        assertThat(calls).hasValue(2);
        server.removeContext("/");
        for (var bad : List.of(envelope("GetParkingInfo", 1002, liveRow(1001, "5")),
            envelope("GetParkingInfo", 1001, liveRow(1, "5")), envelope("GetParkingInfo", 1001, ""))) {
            context(path -> new Reply(200, path.contains("/1001/") ? bad : envelope("GetParkingInfo", 1001, first)));
            assertThat(catchThrowableOfType(() -> source(policy()).realtime(), SeoulParkingSource.Failure.class).issue)
                .isEqualTo(INCOMPLETE_SNAPSHOT);
            server.removeContext("/");
        }
    }

    static String liveRow(int code, String occupied) {
        return """
            {"PKLT_CD":"%d","PKLT_NM":"시민 공영주차장(시)","ADDR":"중구 태평로1가 20-1","PKLT_TYPE":"NW",
            "TPKCT":42,"PRK_STTS_YN":"1","NOW_PRK_VHCL_CNT":%s,"NOW_PRK_VHCL_UPDT_TM":"2026-11-29 11:59:00"}
            """.formatted(code, occupied);
    }

    static String envelope(String service, int total, String entries) {
        return "{\"" + service + "\":{\"RESULT\":{\"CODE\":\"INFO-000\"},\"list_total_count\":" + total + ",\"row\":[" + entries + "]}}";
    }

    private SeoulParkingSource source(AvailabilityPolicy policy) {
        return new SeoulParkingSource(uri, "fixture", "fixture", JSON, policy, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private void listen(Function<String, Reply> replies) { context(replies); server.start(); }

    private void context(Function<String, Reply> replies) {
        server.createContext("/", exchange -> {
            calls.incrementAndGet();
            var reply = replies.apply(exchange.getRequestURI().getPath());
            try (exchange) {
                var bytes = reply.body().getBytes(StandardCharsets.UTF_8);
                if (reply.status() == 429) exchange.getResponseHeaders().add("Retry-After", "45");
                exchange.sendResponseHeaders(reply.status(), bytes.length);
                exchange.getResponseBody().write(bytes);
            } catch (IOException dropped) {
                // 타임아웃 시험에서 응답을 기다리는 클라이언트가 먼저 종료된다.
            }
        });
    }

    record Reply(int status, String body) {}
}
