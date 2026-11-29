package com.parkpredict.api.pricing;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.MonthDay;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

final class KoreanHolidayCalendar {
    enum DayKind {
        WEEKDAY("weekday", "평일"), SATURDAY("saturday", "토요일"), HOLIDAY("holiday", "공휴일");
        final String field;
        final String schedule;
        DayKind(String field, String schedule) { this.field = field; this.schedule = schedule; }
    }

    // 공식 월력요항과 2026년 제헌절·노동절 개정을 반영했다. 일요일은 반복 규칙으로 분류한다.
    private static final Map<Integer, Set<MonthDay>> VERIFIED_YEARS = Map.of(
        2026, dates("01-01 02-16 02-17 02-18 03-01 03-02 05-01 05-05 05-24 05-25 06-03 06-06 07-17 08-15 08-17 09-24 09-25 09-26 10-03 10-05 10-09 12-25"),
        2027, dates("01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27")
    );

    private KoreanHolidayCalendar() {}

    static DayKind classify(LocalDate date) {
        if (date.getDayOfWeek() == DayOfWeek.SUNDAY) return DayKind.HOLIDAY;
        var year = VERIFIED_YEARS.get(date.getYear());
        if (year == null) return null;
        if (year.contains(MonthDay.from(date))) return DayKind.HOLIDAY;
        return date.getDayOfWeek() == DayOfWeek.SATURDAY ? DayKind.SATURDAY : DayKind.WEEKDAY;
    }

    private static Set<MonthDay> dates(String values) {
        return java.util.Arrays.stream(values.split(" ")).map(value -> MonthDay.parse("--" + value))
            .collect(Collectors.toUnmodifiableSet());
    }
}
