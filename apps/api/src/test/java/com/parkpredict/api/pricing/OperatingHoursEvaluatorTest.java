package com.parkpredict.api.pricing;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class OperatingHoursEvaluatorTest {
    private static final Map<String,Object> WEEK = Map.of("days", List.of("평일","토요일","공휴일"),
        "weekdayOpen","08:00","weekdayClose","18:00","saturdayOpen","09:00","saturdayClose","12:00",
        "holidayOpen","00:00","holidayClose","00:00");
    private final OperatingHoursEvaluator evaluator = new OperatingHoursEvaluator();

    @ParameterizedTest
    @CsvSource({
        "2026-12-01T08:00+09:00,60,WITHIN_HOURS", "2026-12-01T17:00+09:00,60,WITHIN_HOURS",
        "2026-12-01T17:59+09:00,2,PARTIAL", "2026-12-01T18:00+09:00,1,OUTSIDE_HOURS",
        "2026-12-01T23:00+09:00,600,PARTIAL", "2026-12-05T09:00+09:00,120,WITHIN_HOURS",
        "2026-12-06T09:00+09:00,60,OUTSIDE_HOURS", "2026-12-25T09:00+09:00,60,OUTSIDE_HOURS",
        "2026-07-17T09:00+09:00,60,OUTSIDE_HOURS", "2027-05-03T10:00+09:00,40,OUTSIDE_HOURS",
        "2028-01-05T08:00+09:00,60,UNKNOWN", "2026-11-30T23:00Z,60,WITHIN_HOURS"
    })
    void usesSeoulDayKindsAndHalfOpenBoundaries(String entered, int minutes, OperatingHoursEvaluator.Status status) {
        assertThat(evaluator.evaluate(WEEK, session(entered,minutes)).status()).isEqualTo(status);
    }

    @Test
    void matchesOfficialAllDayNotationAndYesterdayOvernightSpill() {
        var allDay = Map.<String,Object>of("days", List.of("평일"), "weekdayOpen","00:00","weekdayClose","23:59");
        assertThat(evaluator.evaluate(allDay, session("2026-12-01T23:59+09:00",1)).status())
            .isEqualTo(OperatingHoursEvaluator.Status.WITHIN_HOURS);
        var overnight = Map.<String,Object>of("days", List.of("토요일"), "saturdayOpen","22:00","saturdayClose","02:00");
        assertThat(evaluator.evaluate(overnight, session("2026-12-06T00:30+09:00",90)).status())
            .isEqualTo(OperatingHoursEvaluator.Status.WITHIN_HOURS);
        assertThat(evaluator.evaluate(overnight, session("2026-12-06T00:30+09:00",91)).status())
            .isEqualTo(OperatingHoursEvaluator.Status.PARTIAL);
        assertThat(evaluator.evaluate(Map.of(),session("2026-12-01T11:00+09:00",60)).status())
            .isEqualTo(OperatingHoursEvaluator.Status.UNKNOWN);
    }

    private static ParkingSession session(String date, int minutes) {
        return new ParkingSession(OffsetDateTime.parse(date), minutes);
    }
}
