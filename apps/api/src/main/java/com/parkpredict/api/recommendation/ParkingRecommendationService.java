package com.parkpredict.api.recommendation;

import com.parkpredict.api.availability.AvailabilityResponse;
import com.parkpredict.api.availability.ParkingAvailabilityService;
import com.parkpredict.api.parking.ParkingRecommendationCatalog;
import com.parkpredict.api.pricing.FeeEstimationService;
import com.parkpredict.api.pricing.ParkingSession;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import io.swagger.v3.oas.annotations.media.Schema;

@Service
class ParkingRecommendationService {
    private final ParkingRecommendationCatalog catalog;
    private final FeeEstimationService fees;
    private final ParkingAvailabilityService availability;
    private final RecommendationScorer scorer = new RecommendationScorer();

    ParkingRecommendationService(ParkingRecommendationCatalog catalog, FeeEstimationService fees, ParkingAvailabilityService availability) {
        this.catalog = catalog;
        this.fees = fees;
        this.availability = availability;
    }

    Result recommend(List<UUID> ids, double longitude, double latitude, int radius, ParkingSession session,
                     RecommendationScorer.Weights weights, boolean partialScope) {
        var candidates = catalog.find(ids, longitude, latitude).stream().collect(Collectors.toMap(
            ParkingRecommendationCatalog.Candidate::id, Function.identity()));
        var estimates = fees.estimate(ids, session).items().stream().collect(Collectors.toMap(FeeEstimationService.Estimate::id, Function.identity()));
        var snapshot = availability.cached(ids);
        var states = snapshot.items().stream().collect(Collectors.toMap(AvailabilityResponse.Entry::id, Function.identity()));
        var input = ids.stream().map(id -> new RecommendationScorer.Input(id, candidates.get(id), estimates.get(id), states.get(id))).toList();
        var now = Instant.now();
        var groups = scorer.rank(input, radius, weights, now);
        int ranked = count(groups, RecommendationScorer.Band.RANKED);
        int excluded = count(groups, RecommendationScorer.Band.EXCLUDED);
        boolean includesFresh = groups.stream().anyMatch(g -> g.criteria().contains(RecommendationScorer.Criterion.AVAILABILITY));
        return new Result(session.arrivalAt(), session.durationMinutes(), radius, now, weights, ids.size(), ranked,
            ids.size() - ranked - excluded, excluded, partialScope, includesFresh, snapshot.issue(), groups);
    }

    private int count(List<RecommendationScorer.Group> groups, RecommendationScorer.Band band) {
        return groups.stream().filter(g -> g.band() == band).mapToInt(g -> g.items().size()).sum();
    }

    @Schema(name = "RecommendationResult")
    public record Result(OffsetDateTime arrivalAt, int durationMinutes, int radiusMeters, Instant evaluatedAt,
                         RecommendationScorer.Weights weights, int evaluatedCount, int rankedCount, int reviewCount,
                         int excludedCount, boolean partialScope, boolean usesFreshAvailability,
                         @Schema(nullable = true) AvailabilityResponse.Issue availabilityIssue,
                         List<RecommendationScorer.Group> groups) {}
}
