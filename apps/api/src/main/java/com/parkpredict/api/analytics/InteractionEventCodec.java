package com.parkpredict.api.analytics;

import static com.parkpredict.api.analytics.InteractionEvent.*;

import jakarta.validation.Validator;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.cfg.DateTimeFeature;
import tools.jackson.databind.cfg.EnumFeature;
import tools.jackson.databind.json.JsonMapper;

@Component
class InteractionEventCodec {
    static final int MAX_BYTES = 4096;
    private static final Instant EARLIEST_RECEIPT = Instant.parse("2000-01-01T00:00:00Z");
    private final JsonMapper json = JsonMapper.builder()
        .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, DeserializationFeature.FAIL_ON_TRAILING_TOKENS,
            DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
        .enable(EnumFeature.FAIL_ON_NUMBERS_FOR_ENUMS)
        .disable(DateTimeFeature.WRITE_DATES_AS_TIMESTAMPS, DateTimeFeature.ALWAYS_ALLOW_STRINGIFIED_DATE_TIMESTAMPS)
        .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
        .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
        .build();
    private final Validator validator;

    InteractionEventCodec(Validator validator) {
        this.validator = validator;
    }

    InteractionEvent readInput(byte[] bytes, Instant now) {
        try {
            var tree = readObject(bytes);
            requireTimestamp(tree, "occurredAt");
            var input = json.treeToValue(tree, Input.class);
            validate(input);
            return checked(input, now.truncatedTo(ChronoUnit.MICROS), DataOrigin.BROWSER);
        } catch (JacksonException e) {
            throw invalid();
        }
    }

    InteractionEvent readRecord(byte[] bytes, Instant now) {
        try {
            var tree = readObject(bytes);
            requireTimestamp(tree, "occurredAt");
            requireTimestamp(tree, "receivedAt");
            var record = json.treeToValue(tree, InteractionEvent.class);
            if (record.receivedAt().isBefore(EARLIEST_RECEIPT) || record.receivedAt().isAfter(now.plus(Duration.ofMinutes(5)))) {
                throw invalid();
            }
            var input = new Input(record.eventId(), record.eventType(), record.schemaVersion(), record.occurredAt(), record.payload());
            validate(input);
            var origin = record.dataOrigin() == null ? DataOrigin.LEGACY : record.dataOrigin();
            return checked(input, record.receivedAt().truncatedTo(ChronoUnit.MICROS), origin);
        } catch (JacksonException e) {
            throw invalid();
        }
    }

    byte[] write(Object event) { return json.writeValueAsBytes(event); }

    private JsonNode readObject(byte[] bytes) {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) throw invalid();
        var tree = json.readTree(bytes);
        if (!tree.isObject()) throw invalid();
        return tree;
    }

    private void requireTimestamp(JsonNode tree, String field) {
        if (!tree.path(field).isString()) throw invalid();
    }

    private InteractionEvent checked(Input input, Instant receivedAt, DataOrigin origin) {
        var occurredAt = input.occurredAt().truncatedTo(ChronoUnit.MICROS);
        if (occurredAt.isBefore(receivedAt.minus(Duration.ofDays(1))) || occurredAt.isAfter(receivedAt.plus(Duration.ofMinutes(5)))
            || !input.payload().isObject()
            || input.eventId().matches(DEMO_ID_PATTERN) != (origin == DataOrigin.DEMO)) throw invalid();
        var payload = json.treeToValue(input.payload(), input.eventType().payloadType);
        validate(payload);
        switch (payload) {
            case Search value -> {
                if (!unique(value.filters()) || (value.mode() == SearchMode.RADIUS) != (value.radiusBand() != null)) throw invalid();
            }
            case Fee value -> {
                if (value.calculatedCount() > value.targetCount()) throw invalid();
            }
            case Recommendation value -> {
                checkWeights(value.weights());
                if (!unique(value.criteria()) || value.rankedCount() + value.reviewCount() + value.excludedCount() != value.evaluatedCount()) {
                    throw invalid();
                }
            }
            case PresetConfirmed value -> checkWeights(value.weights());
            case Comparison value -> {
                if (!unique(value.parkingLotIds()) || value.parkingLotIds().size() != value.facilityCount()) throw invalid();
            }
            default -> { }
        }
        return new InteractionEvent(input.eventId(), input.eventType(), input.schemaVersion(), occurredAt, receivedAt,
            json.valueToTree(payload), origin);
    }

    private void validate(Object value) {
        if (!validator.validate(value).isEmpty()) throw invalid();
    }

    private boolean unique(List<?> values) { return new HashSet<>(values).size() == values.size(); }

    private void checkWeights(Weights weights) {
        if (weights.distance() + weights.fee() + weights.availability() == 0) throw invalid();
    }

    private static InvalidEvent invalid() { return new InvalidEvent(); }

    static final class InvalidEvent extends RuntimeException {
        InvalidEvent() { super("INVALID_EVENT"); }
    }
}
