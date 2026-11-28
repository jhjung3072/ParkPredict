package com.parkpredict.api.importer;

final class ImportFailure extends RuntimeException {
    enum Reason {
        CONFIGURATION, IMPORT_ALREADY_RUNNING, SOURCE_AUTH, SOURCE_LIMIT, SOURCE_TIMEOUT,
        SOURCE_RESPONSE, INCOMPLETE_SOURCE, DATABASE, COMMIT_UNKNOWN
    }

    final Reason reason;

    ImportFailure(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }
}
