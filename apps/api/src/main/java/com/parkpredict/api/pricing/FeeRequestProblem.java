package com.parkpredict.api.pricing;

public final class FeeRequestProblem extends RuntimeException {
    private final boolean facilityMissing;

    FeeRequestProblem(boolean facilityMissing) {
        super(facilityMissing ? "PARKING_LOT_NOT_FOUND" : "INVALID_REQUEST");
        this.facilityMissing = facilityMissing;
    }

    public boolean facilityMissing() { return facilityMissing; }
}
