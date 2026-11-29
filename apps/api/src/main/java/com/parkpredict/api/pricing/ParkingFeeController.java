package com.parkpredict.api.pricing;

import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping(value = "/api/v1/parking-lots", consumes = "application/json", produces = "application/json")
@ApiResponse(responseCode = "400", description = "날짜·시간 또는 요청의 형식이 잘못됨",
    content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
@ApiResponse(responseCode = "503", description = "시설 기본정보 저장소 이용 불가",
    content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
public class ParkingFeeController {
    private static final String UUID_PATTERN = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
    private static final String ARRIVAL = "20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::00)?(?:Z|[+-][0-9]{2}:[0-9]{2})";
    private final FeeEstimationService service;

    ParkingFeeController(FeeEstimationService service) { this.service = service; }

    @PostMapping("/fee-estimates/query")
    @Operation(operationId = "queryParkingFeeEstimates", summary = "조회한 시설의 예상 요금을 일괄 계산")
    @ApiResponse(responseCode = "200", description = "시설별 예상 요금, 근거와 운영 상태", useReturnTypeSchema = true)
    public ResponseEntity<FeeEstimationService.Batch> query(@Valid @RequestBody BatchRequest input) {
        var session = session(input.arrivalAt(), input.durationMinutes());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.estimate(input.ids().stream().map(UUID::fromString).toList(), session));
    }

    @PostMapping("/{id}/fee-estimates/series")
    @Operation(operationId = "getParkingFeeSeries", summary = "한 시설의 체류 시간별 예상 요금 구간 계산")
    @ApiResponse(responseCode = "200", description = "양끝 분을 포함한 연속 금액 구간", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "시설 없음",
        content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
    public ResponseEntity<FeeEstimationService.Series> series(
        @PathVariable @Parameter(schema = @Schema(type = "string", format = "uuid")) String id, @Valid @RequestBody SeriesRequest input) {
        if (!id.matches(UUID_PATTERN)) throw new FeeRequestProblem(false);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.series(UUID.fromString(id), session(input.arrivalAt(), input.maxDurationMinutes())));
    }

    private ParkingSession session(String arrivalAt, JsonNode minutes) {
        if (!minutes.isInt()) throw new FeeRequestProblem(false);
        try {
            return new ParkingSession(OffsetDateTime.parse(arrivalAt), minutes.asInt());
        } catch (IllegalArgumentException | DateTimeParseException failure) {
            throw new FeeRequestProblem(false);
        }
    }

    public record BatchRequest(
        @NotNull @Size(min = 1, max = 300)
        @ArraySchema(minItems = 1, maxItems = 300, schema = @Schema(type = "string", format = "uuid"))
        List<@NotBlank @Pattern(regexp = UUID_PATTERN) String> ids,
        @NotBlank @Pattern(regexp = ARRIVAL) @Schema(format = "date-time", description = "분 단위 오프셋 ISO 8601 도착 시각") String arrivalAt,
        @NotNull @Schema(implementation = Integer.class, minimum = "1", maximum = "1440") JsonNode durationMinutes
    ) {}
    public record SeriesRequest(@NotBlank @Pattern(regexp = ARRIVAL) @Schema(format = "date-time") String arrivalAt,
        @NotNull @Schema(implementation = Integer.class, minimum = "1", maximum = "1440") JsonNode maxDurationMinutes) {}
}
