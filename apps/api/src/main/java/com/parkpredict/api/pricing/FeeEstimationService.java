package com.parkpredict.api.pricing;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.SequencedSet;
import java.util.UUID;

import com.parkpredict.api.parking.ParkingFeeCatalog;
import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.stereotype.Service;

@Service
public class FeeEstimationService {
    private final ParkingFeeCatalog catalog;
    private final ParkingFeeCalculator calculator = new ParkingFeeCalculator();
    private final OperatingHoursEvaluator operating = new OperatingHoursEvaluator();

    FeeEstimationService(ParkingFeeCatalog catalog) { this.catalog = catalog; }

    public Batch estimate(List<UUID> requested, ParkingSession session) {
        var ids = new LinkedHashSet<>(requested);
        return project(ids, catalog.find(ids), session);
    }

    Batch project(SequencedSet<UUID> ids, Map<UUID, ParkingFeeCatalog.Profile> found, ParkingSession session) {
        return new Batch(session.arrivalAt(), session.departureAt(), session.durationMinutes(), "KRW",
            ids.stream().map(id -> item(id, found.get(id), session)).toList());
    }

    public Series series(UUID id, ParkingSession session) {
        var profile = catalog.find(List.of(id)).get(id);
        if (profile == null) throw new FeeRequestProblem(true);
        var policy = FeePolicy.read(profile.feeType(), profile.feeTerms());
        var segments = calculator.series(policy, session.durationMinutes());
        return new Series(id, session.arrivalAt(), session.durationMinutes(), "KRW", profile.referenceDate(), segments);
    }

    private Estimate item(UUID id, ParkingFeeCatalog.Profile profile, ParkingSession session) {
        if (profile == null) return new Estimate(id, ParkingFeeCalculator.Status.NOT_FOUND, ParkingFeeCalculator.Reason.FACILITY_NOT_FOUND,
            null, null, null, null, List.of(), new OperatingHoursEvaluator.Evaluation(
                OperatingHoursEvaluator.Status.UNKNOWN, OperatingHoursEvaluator.Reason.MISSING_INTERVAL, List.of()));
        var policy = FeePolicy.read(profile.feeType(), profile.feeTerms());
        var charge = calculator.calculate(policy, session.durationMinutes());
        var passes = new PassReference(policy.dayPermitHours(), policy.dayPermitWon(), policy.monthlyPermitWon());
        return new Estimate(id, charge.status(), charge.reason(), charge.amountWon(), profile.referenceDate(), charge.breakdown(),
            passes, ParkingFeeCalculator.assumptions(charge), operating.evaluate(profile.operatingHours(), session));
    }

    public record Batch(OffsetDateTime arrivalAt, OffsetDateTime departureAt, int durationMinutes,
                        String currency, List<Estimate> items) {}
    public record Estimate(UUID id, ParkingFeeCalculator.Status status, ParkingFeeCalculator.Reason reason,
                           @Schema(types = {"integer", "null"}, format = "int64") Long amountWon,
                           @Schema(types = {"string", "null"}, format = "date") LocalDate sourceDataDate,
                           @Schema(nullable = true) ParkingFeeCalculator.Breakdown breakdown,
                           @Schema(nullable = true) PassReference passes, List<ParkingFeeCalculator.Assumption> assumptions,
                           OperatingHoursEvaluator.Evaluation operating) {}
    public record PassReference(Integer dayPermitHours, Integer dayPermitWon, Integer monthlyPermitWon) {}
    public record Series(UUID id, OffsetDateTime arrivalAt, int maxDurationMinutes, String currency,
                         @Schema(types = {"string", "null"}, format = "date") LocalDate sourceDataDate,
                         List<ParkingFeeCalculator.Segment> segments) {}
}
