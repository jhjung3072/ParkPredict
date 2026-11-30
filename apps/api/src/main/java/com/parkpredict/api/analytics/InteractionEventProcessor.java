package com.parkpredict.api.analytics;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class InteractionEventProcessor {
    enum Result { STORED, DUPLICATE }

    private final JdbcTemplate jdbc;

    InteractionEventProcessor(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(timeout = 5)
    public Result process(InteractionEvent event, ConsumerRecord<byte[], byte[]> source) {
        var id = UUID.fromString(event.eventId());
        var occurredAt = OffsetDateTime.ofInstant(event.occurredAt(), ZoneOffset.UTC);
        var receivedAt = OffsetDateTime.ofInstant(event.receivedAt(), ZoneOffset.UTC);
        var type = event.eventType().name();
        var payload = event.payload().toString();
        int inserted = jdbc.update("""
            INSERT INTO interaction_event (event_id, event_type, schema_version, occurred_at, received_at, payload,
                                           source_topic, source_partition, source_offset, data_origin)
            VALUES (?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?)
            ON CONFLICT (event_id) DO NOTHING
            """, id, type, event.schemaVersion(), occurredAt, receivedAt, payload,
            source.topic(), source.partition(), source.offset(), event.dataOrigin().name());
        if (inserted == 1) {
            if (event.eventType() == InteractionEvent.EventType.PARKING_SELECTED
                || event.eventType() == InteractionEvent.EventType.COMPARISON_EXECUTED) {
                jdbc.update("""
                    INSERT INTO interaction_event_facility (event_id, parking_lot_id)
                    SELECT ?, facility.id FROM interaction_facility_ids(?, ?::jsonb) facility(id)
                    """, id, type, payload);
            }
            return Result.STORED;
        }
        Boolean matches = jdbc.queryForObject("""
            SELECT event_type = ? AND schema_version = ? AND occurred_at = ? AND payload = ?::jsonb
            FROM interaction_event WHERE event_id = ?
            """, Boolean.class, type, event.schemaVersion(), occurredAt, payload, id);
        if (Boolean.TRUE.equals(matches)) return Result.DUPLICATE;
        throw new EventConflict();
    }

    static final class EventConflict extends RuntimeException {
        EventConflict() { super("EVENT_ID_CONFLICT"); }
    }
}
