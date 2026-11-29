package com.parkpredict.api.recommendation;

import com.parkpredict.api.availability.AvailabilityResponse;
import com.parkpredict.api.parking.ParkingRecommendationCatalog.Candidate;
import com.parkpredict.api.pricing.FeeEstimationService.Estimate;
import com.parkpredict.api.pricing.OperatingHoursEvaluator;
import com.parkpredict.api.pricing.ParkingFeeCalculator;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static com.parkpredict.api.pricing.OperatingHoursEvaluator.Status.*;
import static com.parkpredict.api.recommendation.RecommendationScorer.*;
import static org.assertj.core.api.Assertions.*;

class RecommendationScorerTest {
    private static final Instant NOW = Instant.parse("2026-11-30T01:00:00Z");
    private final RecommendationScorer scorer = new RecommendationScorer();

    @ParameterizedTest
    @CsvSource({"BALANCED,2","DISTANCE,1","FEE,2","AVAILABILITY,2"})
    void ordersEachPreset(Mode mode, int expectedFirst) {
        var near = row(1, 100, 25_000L, WITHIN_HOURS, fresh(1, 0, NOW.plusSeconds(1)));
        var free = row(2, 200, 0L, WITHIN_HOURS, fresh(2, 20, NOW.plusSeconds(1)));
        var result = scorer.rank(List.of(near, free), 1000, Weights.preset(mode), NOW).getFirst();
        assertThat(result.band()).isEqualTo(Band.RANKED);
        assertThat(result.items().getFirst().id()).isEqualTo(id(expectedFirst));
        assertThat(result.items().getFirst().breakdown().stream().mapToDouble(Contribution::appliedWeight).sum()).isCloseTo(100, within(.0001));
    }

    @Test
    void keepsReportedAndExpiredCountsOutOfScoringAndLeavesPureAvailabilityUnranked() {
        var report = new AvailabilityResponse.Entry(id(1), AvailabilityResponse.Status.REPORTED, AvailabilityResponse.Freshness.UNKNOWN,
            20, null, null, null, null, NOW, null, NOW.plusSeconds(60), "TS-15099883", 0);
        var a = row(1, 100, 300L, WITHIN_HOURS, report);
        var b = row(2, 120, 1000L, WITHIN_HOURS, fresh(2, 18, NOW));
        var result = scorer.rank(List.of(a, b), 1000, Weights.preset(Mode.BALANCED), NOW).getFirst();
        assertThat(result.criteria()).containsExactly(Criterion.DISTANCE, Criterion.FEE);
        assertThat(result.items().getFirst().reasons()).contains(Reason.SOURCE_REPORTED).doesNotContain(Reason.CURRENTLY_FULL);
        var unavailable = scorer.rank(List.of(a, b), 1000, Weights.preset(Mode.AVAILABILITY), NOW).getFirst();
        assertThat(unavailable.items()).allMatch(item -> item.score() == null && item.rank() == null);
    }

    @Test
    void separatesMissingSignalsAndOperatingLimitsIncludingExactRadius() {
        var result = scorer.rank(List.of(row(1, 1000, 0L, WITHIN_HOURS, fresh(1, 0, NOW.plusSeconds(5))),
            row(2, 20, null, WITHIN_HOURS, null), row(3, 20, 4L, PARTIAL, null),
            row(4, 20, 0L, OUTSIDE_HOURS, null), row(5, 20, 0L, UNKNOWN, null),
            row(6, 1001, 0L, WITHIN_HOURS, null)), 1000, Weights.preset(Mode.BALANCED), NOW);
        assertThat(result).extracting(Group::band).containsExactly(Band.RANKED, Band.PARTIAL, Band.REVIEW, Band.EXCLUDED);
        var ranked = result.getFirst().items().getFirst();
        assertThat(ranked.breakdown()).extracting(Contribution::score).containsExactly(0.0, 100.0, 0.0);
        assertThat(ranked.reasons()).contains(Reason.CURRENTLY_FULL);
        assertThat(result.get(1).criteria()).containsExactly(Criterion.DISTANCE);
        assertThat(result.get(2).items()).allMatch(item -> item.score() == null);
        assertThat(result.getLast().items()).hasSize(2);
    }

    @Test
    void orderIsDeterministicAndAddingCandidatesDoesNotChangeExistingPoints() {
        var a = row(1, 100, 1000L, WITHIN_HOURS, null);
        var b = row(2, 100, 1000L, WITHIN_HOURS, null);
        var c = row(3, 200, 2000L, WITHIN_HOURS, null);
        var weights = Weights.preset(Mode.BALANCED);
        var first = scorer.rank(List.of(b, a), 1000, weights, NOW).getFirst().items();
        assertThat(first).extracting(Item::id).containsExactly(id(1), id(2));
        assertThat(scorer.rank(List.of(a, c, b), 1000, weights, NOW).getFirst().items().subList(0, 2)).isEqualTo(first);
    }

    @ParameterizedTest
    @CsvSource({"0,0,0", "-1,20,30", "30,101,0"})
    void rejectsInvalidWeights(int distance, int fee, int availability) {
        assertThatIllegalArgumentException().isThrownBy(() -> new Weights(distance, fee, availability));
    }

    private static Input row(int index, double distance, Long amount, OperatingHoursEvaluator.Status hours, AvailabilityResponse.Entry availability) {
        var lot = new Candidate(id(index), "시설 " + index, 20, distance);
        var fee = new Estimate(id(index), amount == null ? ParkingFeeCalculator.Status.INSUFFICIENT_DATA : ParkingFeeCalculator.Status.ESTIMATED,
            amount == null ? ParkingFeeCalculator.Reason.MISSING_BASE : ParkingFeeCalculator.Reason.STARTED_UNIT_ESTIMATE,
            amount, null, null, null, List.of(), new OperatingHoursEvaluator.Evaluation(hours, OperatingHoursEvaluator.Reason.COVERED, List.of()));
        return new Input(id(index), lot, fee, availability);
    }

    private static AvailabilityResponse.Entry fresh(int index, int available, Instant until) {
        return new AvailabilityResponse.Entry(id(index), available == 0 ? AvailabilityResponse.Status.FULL : AvailabilityResponse.Status.AVAILABLE,
            AvailabilityResponse.Freshness.FRESH, 20, 20 - available, available, (20 - available) / 20.0,
            NOW.minusSeconds(30), NOW.minusSeconds(20), until, until.plusSeconds(300), "OA-21709", null);
    }

    private static UUID id(int index) { return new UUID(0, index); }
}
