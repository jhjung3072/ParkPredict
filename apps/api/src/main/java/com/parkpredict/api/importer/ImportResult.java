package com.parkpredict.api.importer;

import com.parkpredict.api.parking.ParkingCatalogPublisher.Counts;
import java.time.Instant;
import java.util.UUID;

record ImportResult(UUID runId, String source, String status, String reason,
                    String startedAt, String finishedAt, long received, long inserted, long updated,
                    long unchanged, long duplicates, long reviewed, long failedPages, String lastSuccessfulAt,
                    int pages, int apiCalls) {
    static ImportResult of(ParkingImportStore.Run run, String status, String reason, Instant finished,
                           long received, Counts counts, long failedPages, Instant last,
                           int pages, int apiCalls) {
        return new ImportResult(run == null ? null : run.id(), ParkingImportStore.SOURCE, status, reason,
            run == null ? null : run.startedAt().toString(), format(finished), received, counts.inserted(),
            counts.updated(), counts.unchanged(), counts.duplicates(), counts.reviewed(), failedPages,
            format(last), pages, apiCalls);
    }

    static ImportResult refused(ImportFailure.Reason reason) {
        return of(null, "FAILED", reason.name(), null, 0, Counts.EMPTY, 0, null, 0, 0);
    }

    int exitCode() {
        return "SUCCEEDED".equals(status) ? 0 : 1;
    }

    private static String format(Instant instant) {
        return instant == null ? null : instant.toString();
    }
}
