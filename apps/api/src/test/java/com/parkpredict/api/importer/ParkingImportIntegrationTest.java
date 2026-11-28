package com.parkpredict.api.importer;

import com.parkpredict.api.parking.ParkingCatalogPublisher;
import com.parkpredict.api.parking.ParkingLotRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import javax.sql.DataSource;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static com.parkpredict.api.importer.NationalParkingSourceTest.JSON;
import static com.parkpredict.api.importer.NationalParkingSourceTest.fixture;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertNull;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles("test")
@Testcontainers
class ParkingImportIntegrationTest {
    @Container
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres")).withDatabaseName("parking_import_test");

    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    ParkingLotRepository lots;

    @BeforeEach
    void clearFixtures() {
        jdbc.update("DELETE FROM parkpredict.parking_lot");
        jdbc.update("DELETE FROM parkpredict.import_run");
    }

    @Test
    void publishesAllPagesOnceAndReadsThePointThroughJpa() throws Exception {
        var result = fetchPages(this::defaultReply);
        assertThat(result.exitCode()).isZero();
        assertThat(result.inserted()).isEqualTo(3);
        assertThat(result.pages()).isEqualTo(2);
        assertThat(result.apiCalls()).isEqualTo(3);
        var lot = lots.findBySourceCodeAndExternalId(ParkingImportStore.SOURCE, "0001").orElseThrow();
        assertThat(lot.getLocation().getSRID()).isEqualTo(4326);
        assertThat(lot.getLocation().getX()).isEqualTo(126.978);
        assertThat(lot.getLocation().getY()).isEqualTo(37.5665);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM parkpredict.parking_lot WHERE location IS NULL", Long.class))
            .isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT status FROM parkpredict.import_run WHERE id = ?", String.class, result.runId()))
            .isEqualTo("SUCCEEDED");
    }

    @Test
    void publishesConfirmedCoordinatesWithoutReplacingTheSameVersion() throws Exception {
        var first = fetchPages(dataSource(), this::defaultReply, false);
        assertThat(first.inserted()).isEqualTo(3);
        var id = lotId("0001");
        assertNull(lots.findBySourceCodeAndExternalId(ParkingImportStore.SOURCE, "0001").orElseThrow().getLocation());

        var enriched = fetchPages(this::defaultReply);
        assertThat(enriched.updated()).isEqualTo(1);
        assertThat(enriched.unchanged()).isEqualTo(2);
        var lot = lots.findBySourceCodeAndExternalId(ParkingImportStore.SOURCE, "0001").orElseThrow();
        assertThat(lot.getId()).isEqualTo(id);
        assertThat(lot.getLocation().getSRID()).isEqualTo(4326);
        assertThat(fetchPages(this::defaultReply).updated()).isZero();
        assertThat(lotId("0001")).isEqualTo(id);
    }

    @Test
    void fillsLegacyRawFieldsForTheSameVersion() throws Exception {
        fetchPages(dataSource(), this::defaultReply, false);
        var id = lotId("0001");
        jdbc.update("UPDATE parkpredict.parking_lot SET source_latitude = NULL, source_longitude = NULL");
        assertThat(fetchPages(this::defaultReply).updated()).isEqualTo(3);
        assertThat(lotId("0001")).isEqualTo(id);
        assertThat(jdbc.queryForObject("SELECT source_latitude FROM parkpredict.parking_lot WHERE id = ?",
            String.class, id)).isEqualTo("37.5665");
        assertThat(fetchPages(this::defaultReply).updated()).isZero();
    }

    @Test
    void replaysWithoutChangesAndPreservesIdForGenuineUpdates() throws Exception {
        fetchPages(this::defaultReply);
        var id = lotId("0001");
        for (int i = 0; i < 2; i++) {
            var replay = fetchPages(this::defaultReply);
            assertThat(replay.unchanged()).isEqualTo(3);
            assertThat(replay.inserted()).isZero();
            assertThat(replay.updated()).isZero();
        }

        var newPayload = onePage("""
            {"prkplceNo":"0001","prkplceNm":"newer","referenceDate":"2025-01-03"},
            {"prkplceNo":"9000","prkplceNm":"new","referenceDate":"2025-01-03"}
            """, 2);
        var changed = fetchPages(page -> success(newPayload));
        assertThat(changed.inserted()).isEqualTo(1);
        assertThat(changed.updated()).isEqualTo(1);
        assertThat(lotId("0001")).isEqualTo(id);
        assertThat(lotCount()).isEqualTo(4);

        var conflict = fetchPages(page -> success(onePage(
            "{\"prkplceNo\":\"0001\",\"prkplceNm\":\"conflicting\",\"referenceDate\":\"2025-01-03\"}", 1)));
        assertThat(conflict.reviewed()).isEqualTo(1);
        var older = fetchPages(this::defaultReply);
        assertThat(older.unchanged()).isEqualTo(3);
        assertThat(lots.findBySourceCodeAndExternalId(ParkingImportStore.SOURCE, "0001").orElseThrow().getName())
            .isEqualTo("newer");
    }

    @Test
    void classifiesRepeatedIdsConflictsAndRejectedRows() throws Exception {
        var a = "{\"prkplceNo\":\"A\",\"prkplceNm\":\"same\"}";
        var b = "{\"prkplceNo\":\"B\",\"prkplceNm\":\"left\"}";
        var conflicting = "{\"prkplceNo\":\"B\",\"prkplceNm\":\"right\"}";
        var result = fetchPages(page -> switch (page) {
            case 1 -> success(page(1, 2, 5, a + "," + a));
            case 2 -> success(page(2, 2, 5, b + ",{}"));
            default -> success(page(3, 2, 5, conflicting));
        });
        assertThat(result.received()).isEqualTo(5);
        assertThat(result.inserted()).isEqualTo(1);
        assertThat(result.duplicates()).isEqualTo(1);
        assertThat(result.reviewed()).isEqualTo(3);
    }

    @Test
    void refusesCorruptOrChangingPageSetsWithoutPublishing() throws Exception {
        fetchPages(this::defaultReply);
        var previous = lotId("0001");
        var first = fixture("page-1.json");
        var second = fixture("page-2.json");
        var repeated = page(2, 2, 4, """
            {"prkplceNo":"X","prkplceNm":"test"},{"prkplceNo":"Y","prkplceNm":"test"}
            """);
        var repeatedResult = fetchPages(page -> success(page == 1 ? repeated.replace("\"pageNo\":2", "\"pageNo\":1") : repeated));
        assertThat(repeatedResult.reason()).isEqualTo("INCOMPLETE_SOURCE");

        var changed = fetchPages(page -> success(page == 1 ? first : second.replace("\"totalCount\": 3", "\"totalCount\": 4")));
        assertThat(changed.reason()).isEqualTo("INCOMPLETE_SOURCE");

        var wrongPage = fetchPages(page -> success(page == 1 ? first : second.replace("\"pageNo\": 2", "\"pageNo\": 3")));
        assertThat(wrongPage.reason()).isEqualTo("INCOMPLETE_SOURCE");

        var firstReads = new AtomicInteger();
        var changedOnRecheck = fetchPages(page -> {
            if (page == 2) return success(second);
            return success(firstReads.incrementAndGet() == 1 ? first : first.replace("\"0001\"", "\"9999\""));
        });
        assertThat(changedOnRecheck.reason()).isEqualTo("INCOMPLETE_SOURCE");
        assertThat(changedOnRecheck.pages()).isEqualTo(2);
        assertThat(changedOnRecheck.apiCalls()).isEqualTo(3);

        var failed = fetchPages(page -> page == 1 ? success(first) : new NationalParkingSourceTest.Reply(429, ""));
        assertThat(failed.exitCode()).isNotZero();
        assertThat(failed.reason()).isEqualTo("SOURCE_LIMIT");
        assertThat(failed.failedPages()).isEqualTo(1);
        assertThat(failed.lastSuccessfulAt()).isNotNull();
        assertThat(lotId("0001")).isEqualTo(previous);
        assertThat(lotCount()).isEqualTo(3);
    }

    @Test
    void rollsBackPublicationWhenSuccessHistoryCannotBeWritten() throws Exception {
        fetchPages(this::defaultReply);
        jdbc.execute("ALTER TABLE parkpredict.import_run ADD CONSTRAINT test_reject_success CHECK (status <> 'SUCCEEDED') NOT VALID");
        try {
            var result = fetchPages(page -> success(onePage("{\"prkplceNo\":\"NEW\",\"prkplceNm\":\"test\"}", 1)));
            assertThat(result.reason()).isEqualTo("DATABASE");
            assertThat(lotCount()).isEqualTo(3);
            assertThat(jdbc.queryForObject("SELECT status FROM parkpredict.import_run WHERE id = ?",
                String.class, result.runId())).isEqualTo("FAILED");
        } finally {
            jdbc.execute("ALTER TABLE parkpredict.import_run DROP CONSTRAINT test_reject_success");
        }
    }

    @Test
    void refusesConcurrentImportAndMarksInterruptedRunOnTheNextAttempt() throws Exception {
        jdbc.update("INSERT INTO parkpredict.import_run (source_code) VALUES (?)", ParkingImportStore.SOURCE);
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = executor.submit(() -> fetchPages(page -> {
                entered.countDown();
                try {
                    if (!release.await(4, TimeUnit.SECONDS)) throw new IOException("test deadline");
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new IOException("interrupted");
                }
                return success(onePage("{\"prkplceNo\":\"NEW\",\"prkplceNm\":\"test\"}", 1));
            }));
            try {
                assertThat(entered.await(4, TimeUnit.SECONDS)).isTrue();
                var concurrent = fetchPages(this::defaultReply);
                assertThat(concurrent.reason()).isEqualTo("IMPORT_ALREADY_RUNNING");
                assertThat(concurrent.apiCalls()).isZero();
                assertThat(concurrent.runId()).isNull();
            } finally {
                release.countDown();
            }
            assertThat(first.get(6, TimeUnit.SECONDS).exitCode()).isZero();
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM parkpredict.import_run WHERE status = 'INTERRUPTED'",
            Long.class)).isEqualTo(1);
    }

    @Test
    void recoversACommittedRunWhenTheCommitReplyIsLost() throws Exception {
        var dataSource = new DelegatingDataSource(dataSource()) {
            private final AtomicInteger commits = new AtomicInteger();

            @Override
            public Connection getConnection() throws SQLException {
                var real = super.getConnection();
                return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(),
                    new Class<?>[]{Connection.class}, (proxy, method, args) -> {
                        try {
                            var value = method.invoke(real, args);
                            if ("commit".equals(method.getName()) && commits.incrementAndGet() == 2) {
                                real.close();
                                throw new SQLException("simulated lost commit reply");
                            }
                            return value;
                        } catch (InvocationTargetException error) {
                            throw error.getCause();
                        }
                    });
            }
        };
        var result = fetchPages(dataSource, page -> success(onePage("{\"prkplceNo\":\"NEW\",\"prkplceNm\":\"test\"}", 1)));
        assertThat(result.exitCode()).isZero();
        assertThat(result.inserted()).isEqualTo(1);
        assertThat(lotCount()).isEqualTo(1);
    }

    private ImportResult fetchPages(PageReplies pages) throws Exception {
        return fetchPages(dataSource(), pages);
    }

    private ImportResult fetchPages(DataSource database, PageReplies pages) throws Exception {
        return fetchPages(database, pages, true);
    }

    private ImportResult fetchPages(DataSource database, PageReplies pages, boolean confirmedWgs84) throws Exception {
        try (var server = new NationalParkingSourceTest.SourceServer(http -> {
            var page = Integer.parseInt(http.getRequestURI().getRawQuery().split("pageNo=")[1].split("&")[0]);
            return pages.reply(page);
        }); var source = server.client("dummy")) {
            return new ParkingImportService(new ParkingImportStore(database, JSON), new ParkingCatalogPublisher(),
                source, new ParkingRecordNormalizer(confirmedWgs84, LocalDate.of(2026, 11, 28)), JSON, 2).execute();
        }
    }

    private static DriverManagerDataSource dataSource() {
        return new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }

    private NationalParkingSourceTest.Reply defaultReply(int p) throws IOException {
        return success(fixture("page-" + p + ".json"));
    }

    private UUID lotId(String externalId) {
        return lots.findBySourceCodeAndExternalId(ParkingImportStore.SOURCE, externalId).orElseThrow().getId();
    }

    private long lotCount() {
        return jdbc.queryForObject("SELECT count(*) FROM parkpredict.parking_lot", Long.class);
    }

    private static String onePage(String rows, int total) {
        return page(1, 2, total, rows);
    }

    private static String page(int page, int size, int total, String rows) {
        return """
            {"header":{"resultCode":"00"},"body":{"pageNo":%d,"numOfRows":%d,"totalCount":%d,"items":[%s]}}
            """.formatted(page, size, total, rows);
    }

    private static NationalParkingSourceTest.Reply success(String body) {
        return new NationalParkingSourceTest.Reply(200, body);
    }

    @FunctionalInterface
    private interface PageReplies {
        NationalParkingSourceTest.Reply reply(int page) throws IOException;
    }
}
