package com.parkpredict.api.pricing;

import java.time.OffsetDateTime;
import java.time.ZoneId;

public record ParkingSession(OffsetDateTime arrivalAt, int durationMinutes) {
    public static final int MAX_DURATION = 1440;
    public static final ZoneId KOREA = ZoneId.of("Asia/Seoul");

    public ParkingSession {
        if (arrivalAt == null || arrivalAt.getSecond() != 0 || arrivalAt.getNano() != 0) {
            throw new IllegalArgumentException("A minute-precision arrival is required");
        }
        if (durationMinutes < 1 || durationMinutes > MAX_DURATION) throw new IllegalArgumentException("Invalid duration");
        arrivalAt = arrivalAt.atZoneSameInstant(KOREA).toOffsetDateTime();
        if (arrivalAt.getYear() < 2000 || arrivalAt.getYear() > 2099) throw new IllegalArgumentException("Arrival out of range");
    }

    public OffsetDateTime departureAt() { return arrivalAt.plusMinutes(durationMinutes); }
}
