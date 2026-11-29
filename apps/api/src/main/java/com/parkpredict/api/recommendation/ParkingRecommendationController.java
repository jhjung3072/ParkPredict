package com.parkpredict.api.recommendation;

import com.parkpredict.api.parking.ParkingSearchProblem;
import com.parkpredict.api.pricing.ParkingSession;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping(value = "/api/v1/parking-lots/recommendations", consumes = "application/json", produces = "application/json")
@ApiResponse(responseCode = "400", description = "추천 조건이 잘못됨",
    content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
@ApiResponse(responseCode = "503", description = "시설 저장소 이용 불가",
    content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
public class ParkingRecommendationController {
    private static final String UUID_PATTERN = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
    private static final String ARRIVAL = "20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::00)?(?:Z|[+-][0-9]{2}:[0-9]{2})";
    private final ParkingRecommendationService service;

    ParkingRecommendationController(ParkingRecommendationService service) { this.service = service; }

    @PostMapping("/query")
    @Operation(operationId = "queryParkingRecommendations", summary = "현재 조회 범위의 설명 가능한 추천")
    @ApiResponse(responseCode = "200", description = "운영 및 정보 상태 그룹별 추천", useReturnTypeSchema = true)
    public ResponseEntity<ParkingRecommendationService.Result> query(@Valid @RequestBody Request input) {
        var ids = input.ids().stream().map(UUID::fromString).distinct().toList();
        var lon = coordinate(input.destination().longitude(), 180, "destination.longitude");
        var lat = coordinate(input.destination().latitude(), 90, "destination.latitude");
        var radius = integer(input.radiusMeters(), 1, 10_000, "radiusMeters");
        var minutes = integer(input.durationMinutes(), 1, ParkingSession.MAX_DURATION, "durationMinutes");
        ParkingSession session;
        try {
            session = new ParkingSession(OffsetDateTime.parse(input.arrivalAt()), minutes);
        } catch (IllegalArgumentException | DateTimeParseException failure) {
            throw ParkingSearchProblem.invalid("arrivalAt", "INVALID_VALUE");
        }
        var weights = weights(input);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            service.recommend(ids, lon, lat, radius, session, weights, Boolean.TRUE.equals(input.partialScope())));
    }

    private static RecommendationScorer.Weights weights(Request input) {
        if (input.mode() != RecommendationScorer.Mode.CUSTOM) return RecommendationScorer.Weights.preset(input.mode());
        var value = input.weights();
        if (value == null) throw ParkingSearchProblem.invalid("weights", "REQUIRED");
        int d = integer(value.distance(), 0, 100, "weights.distance");
        int f = integer(value.fee(), 0, 100, "weights.fee");
        int a = integer(value.availability(), 0, 100, "weights.availability");
        if (d + f + a == 0) throw ParkingSearchProblem.invalid("weights", "INVALID_VALUE");
        return new RecommendationScorer.Weights(d, f, a);
    }

    private static double coordinate(JsonNode value, int bound, String field) {
        if (!value.isNumber() || !Double.isFinite(value.asDouble()) || Math.abs(value.asDouble()) > bound) {
            throw ParkingSearchProblem.invalid(field, "INVALID_VALUE");
        }
        return value.asDouble();
    }

    private static int integer(JsonNode value, int min, int max, String field) {
        if (value == null || !value.isInt() || value.asInt() < min || value.asInt() > max) {
            throw ParkingSearchProblem.invalid(field, "INVALID_VALUE");
        }
        return value.asInt();
    }

    @Schema(name = "RecommendationRequest")
    public record Request(@NotNull @Size(min = 1, max = 300) List<@NotBlank @Pattern(regexp = UUID_PATTERN) String> ids,
                          @NotNull @Valid Destination destination,
                          @NotNull @Schema(implementation = Integer.class, minimum = "1", maximum = "10000") JsonNode radiusMeters,
                          @NotBlank @Pattern(regexp = ARRIVAL) @Schema(format = "date-time") String arrivalAt,
                          @NotNull @Schema(implementation = Integer.class, minimum = "1", maximum = "1440") JsonNode durationMinutes,
                          @NotNull RecommendationScorer.Mode mode, @Valid WeightInput weights, Boolean partialScope) {}
    @Schema(name = "RecommendationDestination")
    public record Destination(@NotNull @Schema(implementation = Double.class) JsonNode longitude,
                              @NotNull @Schema(implementation = Double.class) JsonNode latitude) {}
    @Schema(name = "RecommendationWeightInput")
    public record WeightInput(@Schema(implementation = Integer.class) JsonNode distance,
                              @Schema(implementation = Integer.class) JsonNode fee,
                              @Schema(implementation = Integer.class) JsonNode availability) {}
}
