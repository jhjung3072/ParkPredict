package com.parkpredict.api.analytics;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import tools.jackson.databind.JsonNode;

public record InteractionEvent(String eventId, EventType eventType, int schemaVersion, Instant occurredAt,
                               Instant receivedAt, JsonNode payload, DataOrigin dataOrigin) {
    static final String UUID_PATTERN = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
    static final String DEMO_ID_PATTERN = "d1400000-[0-9a-f]{4}-4000-8000-[0-9a-f]{12}";

    public enum DataOrigin { BROWSER, DEMO, LEGACY }

    public enum EventType {
        PARKING_SEARCHED(Search.class), PARKING_SELECTED(Selection.class), AVAILABILITY_REQUESTED(Availability.class),
        FEE_ESTIMATED(Fee.class), RECOMMENDATION_EXECUTED(Recommendation.class),
        RECOMMENDATION_PRESET_CONFIRMED(PresetConfirmed.class), COMPARISON_EXECUTED(Comparison.class);

        final Class<?> payloadType;

        EventType(Class<?> payloadType) { this.payloadType = payloadType; }
    }

    public enum SearchMode { BASIC, BOUNDS, RADIUS }
    public enum Filter { NAME, ADDRESS, OWNERSHIP, LOT_TYPE, FEE_TYPE, MIN_SPACES, VALID_LOCATION, ACCESSIBLE_PARKING }
    public enum RadiusBand { UP_TO_500_M, UP_TO_1_KM, UP_TO_3_KM, UP_TO_10_KM }
    public enum SelectionSource { LIST, MAP }
    public enum AvailabilityAction { INITIAL, REFRESH }
    public enum DurationBand { UP_TO_30_MIN, UP_TO_1_HOUR, UP_TO_2_HOURS, UP_TO_4_HOURS, OVER_4_HOURS }
    public enum Preset { BALANCED, DISTANCE, FEE, AVAILABILITY, CUSTOM }
    public enum Criterion { DISTANCE, FEE, AVAILABILITY }

    @Schema(name = "InteractionEventInput", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Input(
        @NotNull @Pattern(regexp = UUID_PATTERN) @Schema(format = "uuid") String eventId,
        @NotNull EventType eventType,
        @NotNull @Min(1) @Max(1) Integer schemaVersion,
        @NotNull Instant occurredAt,
        @NotNull @Schema(oneOf = {Search.class, Selection.class, Availability.class, Fee.class, Recommendation.class,
            PresetConfirmed.class, Comparison.class}) JsonNode payload
    ) {}

    @Schema(name = "InteractionSearch", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Search(@NotNull SearchMode mode, RadiusBand radiusBand,
                         @NotNull @Size(max = 8) List<@NotNull Filter> filters, @NotNull @Min(0) @Max(300) Integer resultCount) {}

    @Schema(name = "InteractionSelection", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Selection(@NotNull @Pattern(regexp = UUID_PATTERN) @Schema(format = "uuid") String parkingLotId,
                            @NotNull SelectionSource source) {}

    @Schema(name = "InteractionAvailability", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Availability(@NotNull @Min(1) @Max(300) Integer targetCount, @NotNull AvailabilityAction action) {}

    @Schema(name = "InteractionFee", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Fee(@NotNull DurationBand durationBand, @NotNull @Min(1) @Max(300) Integer targetCount,
                      @NotNull @Min(0) @Max(300) Integer calculatedCount) {}

    @Schema(name = "InteractionWeights", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Weights(@NotNull @Min(0) @Max(100) Integer distance, @NotNull @Min(0) @Max(100) Integer fee,
                          @NotNull @Min(0) @Max(100) Integer availability) {}

    @Schema(name = "InteractionRecommendation", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Recommendation(@NotNull Preset preset, @NotNull @Valid Weights weights,
                                 @NotNull @Size(max = 3) List<@NotNull Criterion> criteria,
                                 @NotNull @Min(1) @Max(300) Integer evaluatedCount,
                                 @NotNull @Min(0) @Max(300) Integer rankedCount,
                                 @NotNull @Min(0) @Max(300) Integer reviewCount,
                                 @NotNull @Min(0) @Max(300) Integer excludedCount) {}

    @Schema(name = "InteractionPresetConfirmed", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record PresetConfirmed(@NotNull Preset preset, @NotNull @Valid Weights weights) {}

    @Schema(name = "InteractionComparison", additionalProperties = Schema.AdditionalPropertiesValue.FALSE)
    public record Comparison(@NotNull @Size(min = 2, max = 3) List<@NotNull @Pattern(regexp = UUID_PATTERN) String> parkingLotIds,
                             @NotNull @Min(2) @Max(3) Integer facilityCount) {}
}
