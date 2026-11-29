package com.parkpredict.api.recommendation;

import com.parkpredict.api.availability.AvailabilityResponse;
import com.parkpredict.api.parking.ParkingRecommendationCatalog.Candidate;
import com.parkpredict.api.pricing.FeeEstimationService.Estimate;
import com.parkpredict.api.pricing.OperatingHoursEvaluator.Status;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class RecommendationScorer {
    public enum Mode { BALANCED, DISTANCE, FEE, AVAILABILITY, CUSTOM }
    public enum Criterion { DISTANCE, FEE, AVAILABILITY }
    public enum Band { RANKED, PARTIAL, REVIEW, EXCLUDED }
    public enum Reason { WITHIN_HOURS, PARTIAL_HOURS, HOURS_UNKNOWN, OUTSIDE_HOURS, OUTSIDE_RADIUS, LOCATION_UNKNOWN,
        FACILITY_NOT_FOUND, FEE_UNKNOWN, FRESH_AVAILABILITY_UNKNOWN, SOURCE_REPORTED, CURRENTLY_FULL,
        NEAR_DESTINATION, LOW_ESTIMATED_FEE }

    public record Weights(int distance, int fee, int availability) {
        public Weights {
            if (distance < 0 || distance > 100 || fee < 0 || fee > 100 || availability < 0 || availability > 100
                || distance + fee + availability == 0) throw new IllegalArgumentException("Invalid weights");
        }
        int get(Criterion criterion) {
            return switch (criterion) { case DISTANCE -> distance; case FEE -> fee; case AVAILABILITY -> availability; };
        }
        static Weights preset(Mode mode) {
            return switch (mode) {
                case BALANCED -> new Weights(30, 30, 40);
                case DISTANCE -> new Weights(100, 0, 0);
                case FEE -> new Weights(0, 100, 0);
                case AVAILABILITY -> new Weights(0, 0, 100);
                case CUSTOM -> throw new IllegalArgumentException("Weights required");
            };
        }
    }

    record Input(UUID id, Candidate lot, Estimate fee, AvailabilityResponse.Entry availability) {}
    public record Contribution(Criterion criterion, double score, double appliedWeight, double points) {}
    @Schema(name = "RecommendationItem")
    public record Item(UUID id, Candidate facility, Estimate fee, AvailabilityResponse.Entry availability, Integer rank,
                       Double score, List<Contribution> breakdown, List<Reason> reasons) {}
    public record Group(Band band, List<Criterion> criteria, List<Item> items) {}
    record Key(Band band, List<Criterion> criteria) {}

    List<Group> rank(List<Input> candidates, int radius, Weights weights, Instant now) {
        return sort(score(candidates, radius, weights, now));
    }

    Map<Key, List<Item>> score(List<Input> candidates, int radius, Weights weights, Instant now) {
        boolean anyAvailability = candidates.stream().anyMatch(c -> eligible(c, radius) && verified(c.availability(), now));
        var requested = List.of(Criterion.values()).stream().filter(c -> weights.get(c) > 0)
            .filter(c -> c != Criterion.AVAILABILITY || anyAvailability).toList();
        var groups = new LinkedHashMap<Key, List<Item>>();
        for (var candidate : candidates) {
            var reasons = new ArrayList<Reason>();
            boolean inside = location(candidate, radius, reasons);
            var hours = candidate.fee().operating().status();
            reasons.add(switch (hours) {
                case WITHIN_HOURS -> Reason.WITHIN_HOURS;
                case PARTIAL -> Reason.PARTIAL_HOURS;
                case UNKNOWN -> Reason.HOURS_UNKNOWN;
                case OUTSIDE_HOURS -> Reason.OUTSIDE_HOURS;
            });
            var availability = candidate.availability();
            var fresh = verified(availability, now);
            if (candidate.fee().amountWon() == null) reasons.add(Reason.FEE_UNKNOWN);
            else if (candidate.fee().amountWon() <= 5000) reasons.add(Reason.LOW_ESTIMATED_FEE);
            if (inside && candidate.lot().distanceM() <= radius / 3.0) reasons.add(Reason.NEAR_DESTINATION);
            if (!fresh) reasons.add(Reason.FRESH_AVAILABILITY_UNKNOWN);
            if (availability != null && availability.reportedAvailableSpaces() != null) reasons.add(Reason.SOURCE_REPORTED);
            if (fresh && availability.availableSpaces() == 0) reasons.add(Reason.CURRENTLY_FULL);

            var criteria = inside && hours == Status.WITHIN_HOURS ? requested.stream()
                .filter(c -> c != Criterion.FEE || candidate.fee().amountWon() != null)
                .filter(c -> c != Criterion.AVAILABILITY || fresh).toList() : List.<Criterion>of();
            var band = !inside || hours == Status.OUTSIDE_HOURS ? Band.EXCLUDED
                : hours != Status.WITHIN_HOURS ? Band.REVIEW
                : !criteria.isEmpty() && criteria.equals(requested) ? Band.RANKED : Band.PARTIAL;
            int sum = criteria.stream().mapToInt(weights::get).sum();
            var breakdown = criteria.stream().map(c -> {
                double score = criterionScore(c, candidate, radius);
                double appliedWeight = 100.0 * weights.get(c) / sum;
                return new Contribution(c, score, appliedWeight, score * appliedWeight / 100.0);
            }).toList();
            var score = breakdown.isEmpty() ? null : breakdown.stream().mapToDouble(Contribution::points).sum();
            groups.computeIfAbsent(new Key(band, criteria), ignored -> new ArrayList<>()).add(
                new Item(candidate.id(), candidate.lot(), candidate.fee(), availability, null, score, breakdown, List.copyOf(reasons)));
        }

        return groups;
    }

    List<Group> sort(Map<Key, List<Item>> groups) {
        Comparator<Item> order = Comparator.comparing(Item::score, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(item -> item.facility() == null ? null : item.facility().distanceM(), Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Item::id);
        return groups.entrySet().stream().sorted(Comparator.comparing((Map.Entry<Key, List<Item>> e) -> e.getKey().band())
            .thenComparing(e -> e.getKey().criteria().toString())).map(group -> {
                var sorted = group.getValue().stream().sorted(order).toList();
                var items = new ArrayList<Item>();
                for (int i = 0; i < sorted.size(); i++) {
                    var item = sorted.get(i);
                    items.add(new Item(item.id(), item.facility(), item.fee(), item.availability(), item.score() == null ? null : i + 1,
                        item.score(), item.breakdown(), item.reasons()));
                }
                return new Group(group.getKey().band(), group.getKey().criteria(), List.copyOf(items));
            }).toList();
    }

    private double criterionScore(Criterion criterion, Input input, int radius) {
        return switch (criterion) {
            case DISTANCE -> 100 * Math.max(0, 1 - input.lot().distanceM() / radius);
            case FEE -> 100 / (1.0 + input.fee().amountWon() / 10_000.0);
            case AVAILABILITY -> 100.0 * input.availability().availableSpaces() / input.availability().totalSpaces();
        };
    }

    private boolean eligible(Input input, int radius) {
        return input.lot() != null && input.lot().distanceM() != null && input.lot().distanceM() <= radius
            && input.fee().operating().status() == Status.WITHIN_HOURS;
    }

    private boolean location(Input input, int radius, List<Reason> reasons) {
        if (input.lot() == null) reasons.add(Reason.FACILITY_NOT_FOUND);
        else if (input.lot().distanceM() == null) reasons.add(Reason.LOCATION_UNKNOWN);
        else if (input.lot().distanceM() > radius) reasons.add(Reason.OUTSIDE_RADIUS);
        else return true;
        return false;
    }

    static boolean verified(AvailabilityResponse.Entry value, Instant now) {
        return value != null && value.freshness() == AvailabilityResponse.Freshness.FRESH
            && (value.status() == AvailabilityResponse.Status.AVAILABLE || value.status() == AvailabilityResponse.Status.CONGESTED
                || value.status() == AvailabilityResponse.Status.FULL)
            && value.observedAt() != null && !value.observedAt().isAfter(now) && value.freshUntil() != null
            && value.freshUntil().isAfter(now) && value.usableUntil() != null && value.usableUntil().isAfter(now)
            && value.totalSpaces() != null && value.totalSpaces() > 0 && value.availableSpaces() != null
            && value.availableSpaces() >= 0 && value.availableSpaces() <= value.totalSpaces();
    }
}
