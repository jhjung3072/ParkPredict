package com.parkpredict.api.availability;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import static com.parkpredict.api.availability.AvailabilityResponse.Status.*;

@Service
class ParkingAvailabilityService {
    private final SeoulMappingRepository mappings;
    private final AvailabilitySnapshotService snapshots;
    private final AvailabilityPolicy policy;
    private final Clock clock;

    @Autowired
    ParkingAvailabilityService(SeoulMappingRepository mappings, AvailabilitySnapshotService snapshots, AvailabilityPolicy policy) {
        this(mappings, snapshots, policy, Clock.systemUTC());
    }

    ParkingAvailabilityService(SeoulMappingRepository mappings, AvailabilitySnapshotService snapshots, AvailabilityPolicy policy, Clock clock) {
        this.mappings = mappings;
        this.snapshots = snapshots;
        this.policy = policy;
        this.clock = clock;
    }

    AvailabilityResponse query(List<UUID> requested) {
        var ids = new LinkedHashSet<>(requested);
        var linked = mappings.lookup(ids);
        var resolution = linked.isEmpty() ? new AvailabilitySnapshotService.Result(null, AvailabilityResponse.Cache.NONE, null)
            : snapshots.get();
        var now = clock.instant();
        var entries = ids.stream().map(id -> entry(id, linked.get(id), resolution, now)).toList();
        return new AvailabilityResponse(entries, now, resolution.cache(), resolution.issue());
    }

    private AvailabilityResponse.Entry entry(UUID id, SeoulMappingRepository.Link link,
                                              AvailabilitySnapshotService.Result result, Instant now) {
        if (link == null) return AvailabilityResponse.Entry.unavailable(id, UNSUPPORTED);
        var snapshot = result.snapshot();
        if (snapshot == null) return AvailabilityResponse.Entry.unavailable(id, ERROR);
        var row = snapshot.rows().get(link.code());
        if (row == null || !SeoulFacilityMatcher.sameScope(row, link.name(), link.address(), link.type(), link.total())
            || !validCounts(row) || row.observedAt() == null || row.observedAt().isAfter(snapshot.fetchedAt())
            || row.observedAt().isAfter(now)
            || !row.observedAt().plus(policy.retainFor()).isAfter(now)) {
            return AvailabilityResponse.Entry.unavailable(id, UNKNOWN);
        }
        var freshUntil = row.observedAt().plus(policy.freshFor());
        var usableUntil = row.observedAt().plus(policy.retainFor());
        var cacheExpiry = snapshot.fetchedAt().plus(policy.retainFor());
        if (cacheExpiry.isBefore(usableUntil)) usableUntil = cacheExpiry;
        boolean fresh = now.isBefore(freshUntil) && "1".equals(row.linked()) && result.issue() == null;
        var occupied = row.occupied();
        var available = row.total() - occupied;
        double rate = (double) occupied / row.total();
        var status = fresh ? available == 0 ? FULL : (rate >= 0.85 || available <= 2) ? CONGESTED : AVAILABLE : STALE;
        return new AvailabilityResponse.Entry(id, status, fresh ? AvailabilityResponse.Freshness.FRESH : AvailabilityResponse.Freshness.STALE,
            row.total(), occupied, fresh ? available : null, rate, row.observedAt(), snapshot.fetchedAt(),
            freshUntil, usableUntil, "OA-21709");
    }

    private boolean validCounts(SeoulRow row) {
        return ("1".equals(row.linked()) || "2".equals(row.linked()) || "3".equals(row.linked()))
            && row.occupied() != null && row.occupied() >= 0 && row.occupied() <= row.total();
    }
}
