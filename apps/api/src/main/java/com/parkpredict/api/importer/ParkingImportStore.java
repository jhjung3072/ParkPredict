package com.parkpredict.api.importer;

import com.parkpredict.api.parking.ParkingCatalogPublisher.Counts;
import tools.jackson.databind.json.JsonMapper;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

final class ParkingImportStore {
    static final String SOURCE = "kr-standard-15012896";
    private static final int LOCK_NAMESPACE = 15012896;
    private final DataSource dataSource;
    private final JsonMapper mapper;

    ParkingImportStore(DataSource dataSource, JsonMapper mapper) {
        this.dataSource = dataSource;
        this.mapper = mapper;
    }

    Connection open() throws SQLException {
        return dataSource.getConnection();
    }

    boolean lock(Connection session) throws SQLException {
        try (var statement = session.prepareStatement("SELECT pg_try_advisory_lock(?, 1)")) {
            statement.setInt(1, LOCK_NAMESPACE);
            try (var result = statement.executeQuery()) {
                return result.next() && result.getBoolean(1);
            }
        }
    }

    Run start(Connection session) throws SQLException {
        try (var statement = session.prepareStatement("""
            UPDATE parkpredict.import_run
            SET status = 'INTERRUPTED', reason_code = 'INTERRUPTED', finished_at = greatest(started_at, clock_timestamp())
            WHERE source_code = ? AND status = 'RUNNING'
            """)) {
            statement.setString(1, SOURCE);
            statement.executeUpdate();
        }
        try (var statement = session.prepareStatement("""
            INSERT INTO parkpredict.import_run (source_code) VALUES (?) RETURNING id, started_at
            """)) {
            statement.setString(1, SOURCE);
            try (var rows = statement.executeQuery()) {
                rows.next();
                return new Run(rows.getObject(1, UUID.class), rows.getObject(2, OffsetDateTime.class).toInstant());
            }
        }
    }

    void createStage(Connection session) throws SQLException {
        try (var statement = session.createStatement()) {
            statement.execute("SET search_path TO parkpredict, public, pg_temp");
            statement.execute("""
                CREATE TEMP TABLE parking_import_stage (
                    ordinal bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    external_id text,
                    payload jsonb
                ) ON COMMIT PRESERVE ROWS
                """);
        }
    }

    void stage(Connection session, List<ParkingRecordNormalizer.Row> page) throws SQLException {
        try (var statement = session.prepareStatement("""
            INSERT INTO pg_temp.parking_import_stage (external_id, payload) VALUES (?, CAST(? AS jsonb))
            """)) {
            for (var row : page) {
                statement.setString(1, row.externalId());
                statement.setString(2, row.payload() == null ? null : mapper.writeValueAsString(row.payload()));
                statement.addBatch();
            }
            statement.executeBatch();
        }
    }

    Instant finish(Connection session, Run run, String status, String reason, long received,
                   Counts counts, long failedPages) throws SQLException {
        try (var statement = session.prepareStatement("""
            UPDATE parkpredict.import_run SET
                status = ?, reason_code = ?, finished_at = greatest(started_at, clock_timestamp()),
                received_count = ?, inserted_count = ?, updated_count = ?, unchanged_count = ?,
                duplicate_count = ?, review_count = ?, failed_page_count = ?
            WHERE id = ? AND status = 'RUNNING'
            RETURNING finished_at
            """)) {
            statement.setString(1, status);
            statement.setString(2, reason);
            statement.setLong(3, received);
            statement.setLong(4, counts.inserted());
            statement.setLong(5, counts.updated());
            statement.setLong(6, counts.unchanged());
            statement.setLong(7, counts.duplicates());
            statement.setLong(8, counts.reviewed());
            statement.setLong(9, failedPages);
            statement.setObject(10, run.id());
            try (var rows = statement.executeQuery()) {
                if (!rows.next()) throw new SQLException("Import run is no longer active");
                return rows.getObject(1, OffsetDateTime.class).toInstant();
            }
        }
    }

    Completion completion(Connection session, Run run) throws SQLException {
        try (var statement = session.prepareStatement("""
            SELECT status, finished_at, received_count, inserted_count, updated_count,
                   unchanged_count, duplicate_count, review_count
            FROM parkpredict.import_run WHERE id = ?
            """)) {
            statement.setObject(1, run.id());
            try (var rows = statement.executeQuery()) {
                if (!rows.next()) return null;
                var finishedAt = rows.getObject("finished_at", OffsetDateTime.class);
                return new Completion(rows.getString("status"), finishedAt == null ? null : finishedAt.toInstant(),
                    rows.getLong("received_count"), new Counts(rows.getLong("inserted_count"),
                    rows.getLong("updated_count"), rows.getLong("unchanged_count"),
                    rows.getLong("duplicate_count"), rows.getLong("review_count")));
            }
        }
    }

    Instant lastSuccessfulAt(Connection session) throws SQLException {
        try (var statement = session.prepareStatement("""
            SELECT max(finished_at) FROM parkpredict.import_run WHERE source_code = ? AND status = 'SUCCEEDED'
            """)) {
            statement.setString(1, SOURCE);
            try (var rows = statement.executeQuery()) {
                rows.next();
                var time = rows.getObject(1, OffsetDateTime.class);
                return time == null ? null : time.toInstant();
            }
        }
    }

    record Run(UUID id, Instant startedAt) {}
    record Completion(String status, Instant finishedAt, long received, Counts counts) {}
}
