package com.parkpredict.api.parking;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.parkpredict.api.parking.ParkingSearchCriteria.Mode.BBOX;
import static com.parkpredict.api.parking.ParkingSearchCriteria.Mode.RADIUS;

@RestController
@RequestMapping(path = "/api/v1/parking-lots", produces = "application/json")
@ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
@ApiResponse(responseCode = "400", description = "잘못된 요청", content = @Content(mediaType = "application/problem+json",
    schema = @Schema(implementation = ParkingSearchErrors.Problem.class)))
@ApiResponse(responseCode = "503", description = "기본 데이터 저장소 조회 실패", content = @Content(mediaType = "application/problem+json",
    schema = @Schema(implementation = ParkingSearchErrors.Problem.class)))
class ParkingSearchController {
    private static final Set<String> QUERY_FIELDS = Arrays.stream(ParkingSearchRequest.class.getRecordComponents())
        .map(RecordComponent::getName).collect(Collectors.toUnmodifiableSet());
    private final ParkingSearchService parking;

    ParkingSearchController(ParkingSearchService parking) {
        this.parking = parking;
    }

    @GetMapping
    @Operation(summary = "주차장 목록 및 공간 검색", description = "mode는 list, bbox, radius 중 하나입니다.")
    @ApiResponse(responseCode = "409", description = "이전 게시 판본의 커서", content = @Content(mediaType = "application/problem+json",
        schema = @Schema(implementation = ParkingSearchErrors.Problem.class)))
    ParkingSearchResult list(@Valid @ModelAttribute @ParameterObject ParkingSearchRequest request, HttpServletRequest http) {
        verifyQueryFields(http);
        return parking.search(request, null);
    }

    @GetMapping("/map")
    @Operation(summary = "지도 범위 주차장", description = "west, south, east, north를 WGS84 도 단위로 지정합니다.")
    ParkingSearchResult map(@Valid @ModelAttribute @ParameterObject ParkingSearchRequest request, HttpServletRequest http) {
        verifyQueryFields(http);
        return parking.search(request, BBOX);
    }

    @GetMapping("/nearby")
    @Operation(summary = "목적지 반경 주차장", description = "longitude, latitude, radiusM을 입력합니다. 반경과 거리의 단위는 미터입니다.")
    @ApiResponse(responseCode = "409", description = "이전 게시 판본의 커서", content = @Content(mediaType = "application/problem+json",
        schema = @Schema(implementation = ParkingSearchErrors.Problem.class)))
    ParkingSearchResult nearby(@Valid @ModelAttribute @ParameterObject ParkingSearchRequest request, HttpServletRequest http) {
        verifyQueryFields(http);
        return parking.search(request, RADIUS);
    }

    @GetMapping("/{id}")
    @Operation(summary = "주차장 기본 상세 조회")
    @ApiResponse(responseCode = "404", description = "주차장 없음", content = @Content(mediaType = "application/problem+json",
        schema = @Schema(implementation = ParkingSearchErrors.Problem.class)))
    ParkingSearchResult.Detail detail(@PathVariable UUID id) {
        return parking.detail(id);
    }

    private static void verifyQueryFields(HttpServletRequest http) {
        for (var parameter : http.getParameterMap().entrySet()) {
            if (!QUERY_FIELDS.contains(parameter.getKey())) throw ParkingSearchProblem.invalid("query", "UNSUPPORTED_PARAMETER");
            if (parameter.getValue().length != 1) throw ParkingSearchProblem.invalid(parameter.getKey(), "REPEATED_PARAMETER");
        }
    }
}
