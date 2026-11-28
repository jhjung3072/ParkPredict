package com.parkpredict.api.parking;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record ParkingSearchRequest(
    @Size(max = 16) String mode,
    Double west, Double south, Double east, Double north,
    Double longitude, Double latitude, Integer radiusM, Integer radiusMeters,
    Double destinationLongitude, Double destinationLatitude,
    @Size(max = 100) String name, @Size(max = 100) String address,
    Ownership ownership, LotType lotType, FeeType feeType, @Min(0) Integer minSpaces,
    Boolean accessibleParking, Boolean validLocation,
    @Size(max = 16) String sort, @Min(1) @Max(300) Integer limit, @Size(max = 8192) String cursor
) {
    public enum Ownership { PUBLIC, PRIVATE }
    public enum LotType { ON_STREET, OFF_STREET, ATTACHED }
    public enum FeeType { FREE, PAID, MIXED }
}
