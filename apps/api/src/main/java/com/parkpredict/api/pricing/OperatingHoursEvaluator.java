package com.parkpredict.api.pricing;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.parkpredict.api.pricing.OperatingHoursEvaluator.Status.*;

public final class OperatingHoursEvaluator {
    public enum Status { WITHIN_HOURS, PARTIAL, OUTSIDE_HOURS, UNKNOWN }
    public enum Reason { COVERED, OVERLAP, OUTSIDE, MISSING_INTERVAL, UNVERIFIED_CALENDAR }
    public record Window(OffsetDateTime open, OffsetDateTime close) {}
    public record Evaluation(Status status, Reason reason, List<Window> windows) {}

    public Evaluation evaluate(Map<String, Object> hours, ParkingSession session) {
        if (!(hours.get("days") instanceof List<?> days) || days.isEmpty()) return new Evaluation(UNKNOWN, Reason.MISSING_INTERVAL, List.of());
        var arrival = session.arrivalAt().toLocalDateTime();
        var departure = session.departureAt().toLocalDateTime();
        var valid = new ArrayList<Window>();
        var coveredUntil = arrival;
        boolean overlaps = false;
        Reason uncertain = null;
        for (var day = arrival.toLocalDate().minusDays(1); !day.isAfter(departure.minusNanos(1).toLocalDate()); day = day.plusDays(1)) {
            var midnight = day.atStartOfDay();
            var next = midnight.plusDays(1);
            var kind = KoreanHolidayCalendar.classify(day);
            if (kind == null) {
                if (departure.isAfter(midnight) && arrival.isBefore(next.plusDays(1))) uncertain = Reason.UNVERIFIED_CALENDAR;
                continue;
            }
            if (!days.contains(kind.schedule) && !(day.getDayOfWeek() == DayOfWeek.SUNDAY && days.contains("일요일"))) continue;
            var openTime = time(hours.get(kind.field + "Open"));
            var rawClose = hours.get(kind.field + "Close");
            var closeTime = time(rawClose);
            var starts = openTime == null ? midnight : day.atTime(openTime);
            boolean explicitMidnight = "24:00".equals(rawClose) || LocalTime.MIDNIGHT.equals(openTime) && "23:59".equals(rawClose);
            if (LocalTime.MIDNIGHT.equals(openTime) && LocalTime.MIDNIGHT.equals(closeTime)) continue;
            if (openTime == null || closeTime == null && !explicitMidnight || openTime.equals(closeTime)) {
                var upper = explicitMidnight ? next : closeTime != null ? next.plusMinutes(closeTime.toSecondOfDay() / 60L)
                    : starts.plusDays(openTime == null ? 2 : 1);
                if (uncertain == null && departure.isAfter(starts) && arrival.isBefore(upper)) uncertain = Reason.MISSING_INTERVAL;
                continue;
            }
            var ends = explicitMidnight ? next : day.atTime(closeTime);
            if (ends.isBefore(starts)) ends = ends.plusDays(1);
            boolean intersects = arrival.isBefore(ends) && departure.isAfter(starts);
            if (intersects || !day.isBefore(arrival.toLocalDate())) valid.add(new Window(inKorea(starts), inKorea(ends)));
            if (!intersects) continue;
            overlaps = true;
            if (!starts.isAfter(coveredUntil) && ends.isAfter(coveredUntil)) coveredUntil = ends;
        }
        var windows = List.copyOf(valid);
        if (!coveredUntil.isBefore(departure)) return new Evaluation(WITHIN_HOURS, Reason.COVERED, windows);
        if (uncertain != null) return new Evaluation(UNKNOWN, uncertain, windows);
        return overlaps ? new Evaluation(PARTIAL, Reason.OVERLAP, windows) : new Evaluation(OUTSIDE_HOURS, Reason.OUTSIDE, windows);
    }

    private static OffsetDateTime inKorea(LocalDateTime value) { return value.atZone(ParkingSession.KOREA).toOffsetDateTime(); }

    private static LocalTime time(Object value) {
        if (!(value instanceof String text) || !text.matches("[0-2][0-9]:[0-5][0-9]")) return null;
        try {
            return LocalTime.parse(text);
        } catch (DateTimeParseException invalid) {
            return null;
        }
    }
}
