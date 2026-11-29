package com.parkpredict.api.pricing;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static com.parkpredict.api.pricing.ParkingFeeCalculator.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ParkingFeeCalculatorTest {
    private final ParkingFeeCalculator calculator = new ParkingFeeCalculator();
    private final FeePolicy standard = FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon",1000,"extraMinutes",10,"extraWon",300));

    @ParameterizedTest
    @CsvSource({"1,1000","30,1000","31,1300","40,1300","41,1600","60,1900","120,3700"})
    void roundsStartedExtraUnits(int minutes, long won) {
        var quote = calculator.calculate(standard, minutes);
        assertThat(quote.amountWon()).isEqualTo(won);
        assertThat(quote.status()).isEqualTo(ESTIMATED);
        assertThat(quote.breakdown().excessMinutes()).isEqualTo(Math.max(0, minutes - 30));
    }

    @Test
    void separatesFreeGracePeriodsFromUnknownAndConflictingPolicies() {
        assertThat(calculator.calculate(FeePolicy.read("FREE", Map.of()), 120).amountWon()).isZero();
        assertThat(calculator.calculate(FeePolicy.read("FREE", Map.of("extraWon", 45)), 120).status()).isEqualTo(INVALID_POLICY);
        assertThat(calculator.calculate(FeePolicy.read("MIXED", Map.of()), 120).status()).isEqualTo(UNSUPPORTED);
        var grace = FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon",0,"extraMinutes",10,"extraWon",300));
        assertThat(calculator.calculate(grace,30)).satisfies(quote -> {
            assertThat(quote.amountWon()).isZero();
            assertThat(quote.status()).isEqualTo(ESTIMATED);
        });
        assertThat(calculator.calculate(grace,31).amountWon()).isEqualTo(300L);
    }

    @Test
    void validatesMissingNegativeTextAndZeroUnitValues() {
        assertThat(calculator.calculate(FeePolicy.read(null, Map.of()), 5).status()).isEqualTo(INSUFFICIENT_DATA);
        assertThat(calculator.calculate(FeePolicy.read("PAID", Map.of("basicMinutes", 30)), 5).amountWon()).isNull();
        assertThat(calculator.calculate(FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon",-1)), 5).status()).isEqualTo(INVALID_POLICY);
        assertThat(calculator.calculate(FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon","1000")), 5).status()).isEqualTo(INVALID_POLICY);
        assertThat(calculator.calculate(FeePolicy.read("PAID", Map.of("basicMinutes",0,"basicWon",1000)), 5).status()).isEqualTo(INVALID_POLICY);
        var baseOnly = FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon",500,"extraMinutes",0,"extraWon",0));
        assertThat(calculator.calculate(baseOnly,30).amountWon()).isEqualTo(500L);
        assertThat(calculator.calculate(baseOnly,31).status()).isEqualTo(INSUFFICIENT_DATA);
        var invalidExtra = FeePolicy.read("PAID", Map.of("basicMinutes",30,"basicWon",500,"extraMinutes",0,"extraWon",10));
        assertThat(calculator.calculate(invalidExtra,31).status()).isEqualTo(INVALID_POLICY);
        var freeExtra = FeePolicy.read("PAID", Map.of("basicMinutes",0,"basicWon",0,"extraMinutes",5,"extraWon",0));
        assertThat(calculator.calculate(freeExtra,1440).amountWon()).isZero();
    }

    @Test
    void boundsIntegerArithmeticAndNeverTreatsPassAsAutomaticCap() {
        var maximum = FeePolicy.read("PAID", Map.of("basicMinutes",1,"basicWon",1000000,"extraMinutes",1,"extraWon",1000000,
            "dayPermitWon",10000,"dayPermitMinutes",24));
        assertThat(calculator.calculate(maximum,1440).amountWon()).isEqualTo(1_440_000_000L);
        assertThat(maximum.dayPermitHours()).isEqualTo(24);
        assertThat(FeePolicy.read("PAID", Map.of("dayPermitMinutes",7000)).dayPermitHours()).isNull();
        assertThat(calculator.calculate(FeePolicy.read("PAID", Map.of("basicMinutes",1,"basicWon",Integer.MAX_VALUE)), 1).status())
            .isEqualTo(INVALID_POLICY);
        assertThatThrownBy(() -> calculator.calculate(standard, 1441)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> calculator.calculate(standard, 0)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void seriesRetainsExactBoundariesAndGapsWithoutGuessingZero() {
        var curve = calculator.series(standard, 41);
        assertThat(curve).extracting(ParkingFeeCalculator.Segment::fromMinute).containsExactly(1,31,41);
        assertThat(curve).extracting(ParkingFeeCalculator.Segment::throughMinute).containsExactly(30,40,41);
        long before = 0;
        for (int minute = 1; minute <= 1440; minute++) {
            long current = calculator.calculate(standard, minute).amountWon();
            assertThat(current).isGreaterThanOrEqualTo(before);
            before = current;
        }
        var sparse = calculator.series(FeePolicy.read("PAID", Map.of("basicMinutes", 30, "basicWon", 1000)), 60);
        assertThat(sparse.getLast().fromMinute()).isEqualTo(31);
        assertThat(sparse.getLast().amountWon()).isNull();
        assertThat(sparse.getLast().status()).isEqualTo(INSUFFICIENT_DATA);
    }
}
