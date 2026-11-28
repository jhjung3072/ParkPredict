package com.parkpredict.api.importer;

import com.parkpredict.api.parking.ParkingCatalogPublisher;
import com.parkpredict.api.parking.ParkingCatalogPublisher.Counts;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.HashSet;
import java.util.HexFormat;

import static com.parkpredict.api.importer.ImportFailure.Reason.*;

final class ParkingImportService {
    private static final int MAX_PAGES = 100;

    private final ParkingImportStore store;
    private final ParkingCatalogPublisher publisher;
    private final NationalParkingSourceClient source;
    private final ParkingRecordNormalizer normalizer;
    private final JsonMapper mapper;
    private final int pageSize;

    ParkingImportService(ParkingImportStore store, ParkingCatalogPublisher publisher,
                         NationalParkingSourceClient source, ParkingRecordNormalizer normalizer,
                         JsonMapper mapper, int pageSize) {
        this.store = store;
        this.publisher = publisher;
        this.source = source;
        this.normalizer = normalizer;
        this.mapper = mapper;
        this.pageSize = pageSize;
    }

    ImportResult execute() {
        var progress = new Progress();
        ImportResult result;
        try (var session = store.open()) {
            // 이 DataSource는 풀을 거치지 않는다. 물리 연결 종료가 세션 락과 임시 테이블을 해제한다.
            if (!store.lock(session)) return ImportResult.refused(IMPORT_ALREADY_RUNNING);
            progress.lastSuccess = store.lastSuccessfulAt(session);
            progress.run = store.start(session);

            try {
                store.createStage(session);
                collect(session, progress);
                result = publish(session, progress);
            } catch (ImportFailure failure) {
                result = fail(session, progress, failure.reason);
            } catch (SQLException | RuntimeException failure) {
                result = fail(session, progress, DATABASE);
            }
        } catch (SQLException failure) {
            return recoverAfterDisconnect(progress);
        }
        return result;
    }

    private void collect(Connection session, Progress progress) throws SQLException {
        var fingerprints = new HashSet<String>();
        int requestedSize = pageSize;
        int expectedPages = 1;
        int total = -1;
        String firstFingerprint = null;

        for (int requested = 1; requested <= expectedPages; requested++) {
            NationalParkingSourceClient.Page page;
            String fingerprint;
            try {
                page = source.fetch(requested, requestedSize);
                if (requested == 1) {
                    total = page.total();
                    if (page.size() <= 0 || page.size() > requestedSize) throw new ImportFailure(INCOMPLETE_SOURCE);
                    requestedSize = page.size();
                    expectedPages = Math.max(1, Math.ceilDiv(total, requestedSize));
                    if (expectedPages > MAX_PAGES) throw new ImportFailure(SOURCE_LIMIT);
                }
                verifyPage(page, requested, requestedSize, total, progress.received);
                fingerprint = fingerprint(page);
                if (!fingerprints.add(fingerprint)) throw new ImportFailure(INCOMPLETE_SOURCE);
                if (requested == 1) firstFingerprint = fingerprint;
            } catch (ImportFailure failure) {
                progress.failedPages++;
                throw failure;
            }
            progress.received += page.rows().size();
            // 외부 I/O는 다음 페이지 조회 시 트랜잭션 밖에 있다.
            session.setAutoCommit(false);
            store.stage(session, page.rows().stream().map(normalizer::normalize).toList());
            session.commit();
            session.setAutoCommit(true);
            progress.pages++;
        }

        if (progress.received != total) throw new ImportFailure(INCOMPLETE_SOURCE);
        if (expectedPages > 1) {
            try {
                var firstPage = source.fetch(1, requestedSize);
                verifyPage(firstPage, 1, requestedSize, total, 0);
                if (!fingerprint(firstPage).equals(firstFingerprint)) throw new ImportFailure(INCOMPLETE_SOURCE);
            } catch (ImportFailure failure) {
                progress.failedPages++;
                throw failure;
            }
        }
    }

    private static void verifyPage(NationalParkingSourceClient.Page page, int number, int size, int total, long alreadyRead) {
        if (page.number() != number || page.size() != size || page.total() != total
            || page.rows().size() != Math.min(size, total - alreadyRead)) {
            throw new ImportFailure(INCOMPLETE_SOURCE);
        }
    }

    private String fingerprint(NationalParkingSourceClient.Page page) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            page.rows().stream().map(mapper::writeValueAsString).sorted().forEach(row -> {
                digest.update(row.getBytes(StandardCharsets.UTF_8));
                digest.update((byte) '\n');
            });
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("SHA-256 unavailable");
        }
    }

    private ImportResult publish(Connection session, Progress progress) throws SQLException {
        session.setAutoCommit(false);
        var counts = publisher.publish(session, ParkingImportStore.SOURCE);
        var finished = store.finish(session, progress.run, "SUCCEEDED", null, progress.received, counts, 0);
        progress.committing = true;
        session.commit();
        progress.committing = false;
        return summary(progress, "SUCCEEDED", null, finished, counts, finished);
    }

    private ImportResult fail(Connection session, Progress progress, ImportFailure.Reason reason) {
        try {
            if (!session.getAutoCommit()) {
                session.rollback();
                session.setAutoCommit(true);
            }
            if (progress.committing) {
                var completed = store.completion(session, progress.run);
                if (completed == null) return unknown(progress);
                if ("SUCCEEDED".equals(completed.status())) return recovered(progress, completed);
            }
            var finished = store.finish(session, progress.run, "FAILED", reason.name(),
                progress.received, Counts.EMPTY, progress.failedPages);
            return summary(progress, "FAILED", reason, finished, Counts.EMPTY, progress.lastSuccess);
        } catch (SQLException failure) {
            return recoverAfterDisconnect(progress);
        }
    }

    private ImportResult recoverAfterDisconnect(Progress progress) {
        if (progress.run == null) return ImportResult.refused(DATABASE);
        try (var verification = store.open()) {
            var completed = store.completion(verification, progress.run);
            if (completed != null && "SUCCEEDED".equals(completed.status())) return recovered(progress, completed);
            if (progress.committing) return unknown(progress);
            if (completed != null && "RUNNING".equals(completed.status())) {
                var finished = store.finish(verification, progress.run, "FAILED", DATABASE.name(),
                    progress.received, Counts.EMPTY, progress.failedPages);
                return summary(progress, "FAILED", DATABASE, finished, Counts.EMPTY, progress.lastSuccess);
            }
        } catch (SQLException failure) {
            if (progress.committing) return unknown(progress);
        }
        return summary(progress, "FAILED", DATABASE, null, Counts.EMPTY, progress.lastSuccess);
    }

    private ImportResult recovered(Progress progress, ParkingImportStore.Completion completed) {
        progress.received = completed.received();
        return summary(progress, "SUCCEEDED", null, completed.finishedAt(), completed.counts(), completed.finishedAt());
    }

    private ImportResult unknown(Progress progress) {
        return summary(progress, "UNKNOWN", COMMIT_UNKNOWN, null, Counts.EMPTY, progress.lastSuccess);
    }

    private ImportResult summary(Progress progress, String state, ImportFailure.Reason reason,
                                 Instant finished, Counts counts, Instant last) {
        return ImportResult.of(progress.run, state, reason == null ? null : reason.name(), finished,
            progress.received, counts, progress.failedPages, last, progress.pages, source.attempts());
    }

    private static final class Progress {
        private ParkingImportStore.Run run;
        private Instant lastSuccess;
        private long received;
        private long failedPages;
        private int pages;
        private boolean committing;
    }
}
