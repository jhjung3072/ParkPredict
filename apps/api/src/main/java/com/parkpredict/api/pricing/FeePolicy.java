package com.parkpredict.api.pricing;

import java.math.BigDecimal;
import java.util.Map;

record FeePolicy(String type, Integer baseMinutes, Integer baseWon, Integer extraMinutes, Integer extraWon,
                 Integer dayPermitHours, Integer dayPermitWon, Integer monthlyPermitWon) {
    static final int INVALID = -1;
    private static final int UNIT_LIMIT = 1_000_000;

    static FeePolicy read(String type, Map<String, Object> terms) {
        return new FeePolicy(type, number(terms, "basicMinutes", ParkingSession.MAX_DURATION),
            number(terms, "basicWon", UNIT_LIMIT), number(terms, "extraMinutes", ParkingSession.MAX_DURATION),
            number(terms, "extraWon", UNIT_LIMIT), positiveReference(terms, "dayPermitMinutes", 24), reference(terms, "dayPermitWon"),
            reference(terms, "monthlyPermitWon"));
    }

    private static Integer reference(Map<String, Object> terms, String key) {
        return positiveReference(terms, key, Integer.MAX_VALUE);
    }

    private static Integer positiveReference(Map<String, Object> terms, String key, int limit) {
        // 기존 JSON 키는 원천 값을 그대로 보관한다. 표준의 1일권 적용시간 단위는 시간이다.
        var value = number(terms, key, limit);
        return value != null && value > 0 ? value : null;
    }

    private static Integer number(Map<String, Object> terms, String key, int limit) {
        var value = terms.get(key);
        if (value == null) return null;
        if (!(value instanceof Number)) return INVALID;
        try {
            var integer = new BigDecimal(value.toString()).intValueExact();
            return integer >= 0 && integer <= limit ? integer : INVALID;
        } catch (ArithmeticException | NumberFormatException invalid) {
            return INVALID;
        }
    }
}
