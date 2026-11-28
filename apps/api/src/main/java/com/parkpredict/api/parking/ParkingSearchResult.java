package com.parkpredict.api.parking;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record ParkingSearchResult(List<Item> items, @Schema(types = {"string", "null"}) String nextCursor,
                                  boolean truncated) {
    public record Item(UUID id, String name,
                       @Schema(types = {"string", "null"}) String roadAddress,
                       @Schema(types = {"string", "null"}) String lotAddress,
                       @Schema(types = {"string", "null"}) String ownership,
                       @Schema(types = {"string", "null"}) String lotType,
                       @Schema(types = {"integer", "null"}, format = "int32") Integer totalSpaces,
                       @Schema(types = {"string", "null"}) String feeType,
                       @Schema(types = {"boolean", "null"}) Boolean accessibleParking,
                       String locationStatus,
                       @Schema(types = {"number", "null"}, format = "double", description = "WGS84 경도") Double longitude,
                       @Schema(types = {"number", "null"}, format = "double", description = "WGS84 위도") Double latitude,
                       @Schema(types = {"number", "null"}, format = "double", description = "타원체 직선거리 (미터)") Double distanceM) {}

    public record Detail(UUID id, String name,
                         @Schema(types = {"string", "null"}) String roadAddress,
                         @Schema(types = {"string", "null"}) String lotAddress,
                         @Schema(types = {"string", "null"}) String ownership,
                         @Schema(types = {"string", "null"}) String lotType,
                         @Schema(types = {"integer", "null"}, format = "int32") Integer totalSpaces,
                         @Schema(types = {"string", "null"}) String feeType,
                         @Schema(types = {"boolean", "null"}) Boolean accessibleParking,
                         String locationStatus,
                         @Schema(types = {"number", "null"}, format = "double") Double longitude,
                         @Schema(types = {"number", "null"}, format = "double") Double latitude,
                         String sourceCode,
                         @Schema(types = {"string", "null"}, format = "date") LocalDate referenceDate,
                         @Schema(types = {"string", "null"}) String managerName,
                         @Schema(types = {"string", "null"}) String providerName,
                         @Schema(types = {"object", "null"}) Map<String, Object> operatingHours,
                         @Schema(types = {"object", "null"}) Map<String, Object> feeTerms) {}
}
