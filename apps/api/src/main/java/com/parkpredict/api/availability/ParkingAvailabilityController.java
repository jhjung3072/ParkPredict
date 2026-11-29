package com.parkpredict.api.availability;

import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ParkingAvailabilityController {
    private final ParkingAvailabilityService service;

    ParkingAvailabilityController(ParkingAvailabilityService service) { this.service = service; }

    @PostMapping(path = "/api/v1/parking-lots/availability/query", consumes = MediaType.APPLICATION_JSON_VALUE,
        produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(operationId = "queryParkingAvailability", summary = "조회한 주차장의 서울시 현황을 일괄 확인",
        responses = @ApiResponse(responseCode = "200", description = "현황·미연동·개별 오류를 포함한 결과"))
    @ApiResponse(responseCode = "400", description = "잘못된 요청",
        content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
    @ApiResponse(responseCode = "503", description = "시설 매핑 저장소 조회 실패",
        content = @Content(mediaType = "application/problem+json", schema = @Schema(ref = "#/components/schemas/Problem")))
    public ResponseEntity<AvailabilityResponse> query(@Valid @RequestBody Request request) {
        var result = service.query(request.ids.stream().map(UUID::fromString).toList());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    public record Request(
        @NotNull @Size(min = 1, max = 300)
        @ArraySchema(minItems = 1, maxItems = 300, schema = @Schema(type = "string", format = "uuid"))
        List<@NotBlank @Pattern(regexp = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}") String> ids
    ) {}
}
