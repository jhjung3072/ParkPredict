package com.parkpredict.api.parking;

import org.springframework.http.HttpStatus;

public final class ParkingSearchProblem extends RuntimeException {
    final HttpStatus status;
    final String code;
    final String field;
    final String fieldCode;

    private ParkingSearchProblem(HttpStatus status, String code, String field, String fieldCode) {
        super(code);
        this.status = status;
        this.code = code;
        this.field = field;
        this.fieldCode = fieldCode;
    }

    public static ParkingSearchProblem invalid(String field, String fieldCode) {
        return new ParkingSearchProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", field, fieldCode);
    }

    static ParkingSearchProblem notFound() {
        return new ParkingSearchProblem(HttpStatus.NOT_FOUND, "PARKING_LOT_NOT_FOUND", null, null);
    }

    static ParkingSearchProblem staleCursor() {
        return new ParkingSearchProblem(HttpStatus.CONFLICT, "STALE_CURSOR", null, null);
    }
}
