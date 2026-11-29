package com.parkpredict.api.availability;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import io.swagger.v3.oas.annotations.media.Schema;

public record AvailabilityResponse(
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Entry> items,
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Instant queriedAt,
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Cache cache,
    @Schema(types = {"string", "null"}, nullable = true) Issue issue
) {
    public enum Status { AVAILABLE, CONGESTED, FULL, STALE, UNKNOWN, UNSUPPORTED, UNLINKED, REPORTED, ERROR }
    public enum Freshness { FRESH, STALE, UNKNOWN }
    public enum Cache { NONE, HIT, REFRESHED, STALE }
    public enum Issue {
        SOURCE_UNCONFIGURED, SOURCE_AUTH, SOURCE_LIMIT, SOURCE_TIMEOUT, SOURCE_HTTP, SOURCE_RESPONSE,
        INCOMPLETE_SNAPSHOT, REDIS_UNAVAILABLE, CACHE_INVALID, REFRESH_BUSY
    }

    public record Entry(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Status status,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) Freshness freshness,
        @Schema(types = {"integer", "null"}) Integer totalSpaces,
        @Schema(types = {"integer", "null"}) Integer occupiedSpaces,
        @Schema(types = {"integer", "null"}) Integer availableSpaces,
        @Schema(types = {"number", "null"}, description = "점유 비율 0~1") Double occupancyRate,
        @Schema(types = {"string", "null"}, format = "date-time") Instant observedAt,
        @Schema(types = {"string", "null"}, format = "date-time") Instant fetchedAt,
        @Schema(types = {"string", "null"}, format = "date-time") Instant freshUntil,
        @Schema(types = {"string", "null"}, format = "date-time") Instant usableUntil,
        @Schema(types = {"string", "null"}) String source,
        @Schema(types = {"integer", "null"}, description = "관측 시각이 확인되지 않은 원천 보고 잔여면") Integer reportedAvailableSpaces
    ) {
        static Entry unavailable(UUID id, Status status) {
            return unavailable(id, status, status == Status.UNSUPPORTED || status == Status.UNLINKED ? null : "OA-21709");
        }
        static Entry unavailable(UUID id, Status status, String source) {
            return new Entry(id, status, Freshness.UNKNOWN, null, null, null, null, null, null, null, null, source, null);
        }
    }
}
