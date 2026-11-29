package com.parkpredict.api.pricing;

import java.util.ArrayList;
import java.util.List;

import static com.parkpredict.api.pricing.ParkingFeeCalculator.Status.*;
import static com.parkpredict.api.pricing.ParkingFeeCalculator.Reason.*;

public final class ParkingFeeCalculator {
    public enum Status { ESTIMATED, FREE, UNSUPPORTED, INSUFFICIENT_DATA, INVALID_POLICY, NOT_FOUND }
    public enum Reason { SOURCE_FREE, STARTED_UNIT_ESTIMATE, MISSING_FEE_TYPE, MIXED_POLICY, MISSING_BASE,
        INVALID_BASE, MISSING_EXTRA, INVALID_EXTRA, CONFLICTING_FREE_POLICY, FACILITY_NOT_FOUND }
    public enum Assumption { CONTINUOUS_STAY, STARTED_UNIT_ROUNDING, DISCOUNTS_EXCLUDED, PASSES_EXCLUDED }
    public record Breakdown(int baseMinutes, int baseWon, int excessMinutes, Integer extraMinutes,
                            Integer extraUnitWon, long extraUnits, long extraSubtotalWon) {}
    public record Charge(Status status, Reason reason, Long amountWon, Breakdown breakdown) {}
    public record Segment(int fromMinute, int throughMinute, Long amountWon, Status status, Reason reason) {}

    Charge calculate(FeePolicy policy, int minutes) {
        if (minutes < 1 || minutes > ParkingSession.MAX_DURATION) throw new IllegalArgumentException("Invalid duration");
        if (policy.type() == null) return missing(INSUFFICIENT_DATA, MISSING_FEE_TYPE);
        if ("MIXED".equals(policy.type())) return missing(UNSUPPORTED, MIXED_POLICY);
        if ("FREE".equals(policy.type())) {
            return positive(policy.baseWon()) || positive(policy.extraWon()) || policy.dayPermitWon() != null
                || policy.monthlyPermitWon() != null || invalid(policy.baseWon()) || invalid(policy.extraWon())
                ? missing(INVALID_POLICY, CONFLICTING_FREE_POLICY) : new Charge(FREE, SOURCE_FREE, 0L, null);
        }
        if (!"PAID".equals(policy.type())) return missing(UNSUPPORTED, MISSING_FEE_TYPE);

        var baseTime = policy.baseMinutes();
        var base = policy.baseWon();
        if (baseTime == null || base == null) return missing(INSUFFICIENT_DATA, MISSING_BASE);
        if (invalid(baseTime) || invalid(base) || baseTime == 0 && base > 0) return missing(INVALID_POLICY, INVALID_BASE);

        int excess = Math.max(0, minutes - baseTime);
        var unit = policy.extraMinutes();
        var cost = policy.extraWon();
        boolean validExtra = positive(unit) && cost != null && !invalid(cost);
        long units = 0;
        long subtotal = 0;
        if (excess > 0) {
            if (invalid(unit) || invalid(cost) || unit != null && unit == 0 && positive(cost)) return missing(INVALID_POLICY, INVALID_EXTRA);
            if (!validExtra) return missing(INSUFFICIENT_DATA, MISSING_EXTRA);
            units = Math.ceilDiv((long) excess, unit.longValue());
            subtotal = Math.multiplyExact(units, cost.longValue());
        }
        return new Charge(ESTIMATED, STARTED_UNIT_ESTIMATE, Math.addExact(base.longValue(), subtotal),
            new Breakdown(baseTime, base, excess, validExtra ? unit : null, validExtra ? cost : null, units, subtotal));
    }

    List<Segment> series(FeePolicy policy, int limit) {
        if (limit < 1 || limit > ParkingSession.MAX_DURATION) throw new IllegalArgumentException("Invalid duration");
        var result = new ArrayList<Segment>();
        int start = 1;
        var previous = calculate(policy, start);
        for (int minute = 2; minute <= limit; minute++) {
            var current = calculate(policy, minute);
            if (!java.util.Objects.equals(previous.amountWon(), current.amountWon()) || previous.status() != current.status()
                || previous.reason() != current.reason()) {
                result.add(segment(start, minute - 1, previous));
                start = minute;
                previous = current;
            }
        }
        result.add(segment(start, limit, previous));
        return List.copyOf(result);
    }

    static Charge missing(Status status, Reason reason) { return new Charge(status, reason, null, null); }

    private static Segment segment(int start, int end, Charge value) {
        return new Segment(start, end, value.amountWon(), value.status(), value.reason());
    }

    private static boolean positive(Integer n) { return n != null && n > 0; }
    private static boolean invalid(Integer n) { return n != null && n == FeePolicy.INVALID; }

    static List<Assumption> assumptions(Charge value) {
        return value.status() == ESTIMATED ? List.of(Assumption.CONTINUOUS_STAY, Assumption.STARTED_UNIT_ROUNDING,
            Assumption.DISCOUNTS_EXCLUDED, Assumption.PASSES_EXCLUDED) : List.of();
    }
}
