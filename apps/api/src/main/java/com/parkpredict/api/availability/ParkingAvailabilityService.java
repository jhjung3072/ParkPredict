package com.parkpredict.api.availability;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import static com.parkpredict.api.availability.AvailabilityResponse.Status.*;

@Service
public class ParkingAvailabilityService {
    private final SeoulMappingRepository mappings;
    private final AvailabilitySnapshotService snapshots;
    private final TsMappingRepository tsMappings;
    private final AvailabilitySnapshotService tsSnapshots;
    private final AvailabilityPolicy policy;
    private final Clock clock;

    @Autowired
    ParkingAvailabilityService(SeoulMappingRepository mappings, AvailabilitySnapshotService snapshots, AvailabilityPolicy policy,
                               TsMappingRepository tsMappings, TsParkingSource source, AvailabilitySnapshotCache cache) {
        this(mappings, snapshots, policy, Clock.systemUTC(), tsMappings,
            new AvailabilitySnapshotService(cache.forTs(), () -> source.realtime(policy.sourceBudget()), policy, Clock.systemUTC()));
    }

    ParkingAvailabilityService(SeoulMappingRepository mappings, AvailabilitySnapshotService snapshots, AvailabilityPolicy policy, Clock clock) {
        this(mappings, snapshots, policy, clock, null, null);
    }

    private ParkingAvailabilityService(SeoulMappingRepository mappings, AvailabilitySnapshotService snapshots,
        AvailabilityPolicy policy, Clock clock, TsMappingRepository tsMappings, AvailabilitySnapshotService tsSnapshots) {
        this.mappings = mappings;
        this.snapshots = snapshots;
        this.policy = policy;
        this.clock = clock;
        this.tsMappings = tsMappings;
        this.tsSnapshots = tsSnapshots;
    }

    AvailabilityResponse query(List<UUID> requested) {
        return query(requested, true);
    }

    public AvailabilityResponse cached(List<UUID> requested) {
        return query(requested, false);
    }

    private AvailabilityResponse query(List<UUID> requested, boolean refresh) {
        var ids = new LinkedHashSet<>(requested);
        var linked = mappings.lookup(ids);
        var ts = tsMappings == null ? java.util.Map.<UUID, TsMappingRepository.Link>of() : tsMappings.lookup(ids);
        var none = new AvailabilitySnapshotService.Result(null, AvailabilityResponse.Cache.NONE, null);
        AvailabilitySnapshotService.Result seoulResult;
        AvailabilitySnapshotService.Result tsResult;
        if (!linked.isEmpty() && !ts.isEmpty()) {
            try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
                var seoul = CompletableFuture.supplyAsync(() -> resolve(snapshots, refresh), executor);
                tsResult = resolve(tsSnapshots, refresh);
                seoulResult = seoul.join();
            }
        } else {
            seoulResult = linked.isEmpty() ? none : resolve(snapshots, refresh);
            tsResult = ts.isEmpty() ? none : resolve(tsSnapshots, refresh);
        }
        var now = clock.instant();
        var entries = ids.stream().map(id -> {
            var seoul = entry(id, linked.get(id), seoulResult, now);
            if (ts.get(id) == null || seoul.freshness() == AvailabilityResponse.Freshness.FRESH) return seoul;
            var report = tsEntry(id, ts.get(id), tsResult, now);
            if (report.status() == REPORTED || seoul.status() == UNLINKED || seoul.status() == ERROR) return report;
            return seoul;
        }).toList();
        var cache = java.util.stream.Stream.of(seoulResult.cache(), tsResult.cache()).max(java.util.Comparator.comparingInt(value ->
            switch (value) { case NONE -> 0; case STALE -> 1; case HIT -> 2; case REFRESHED -> 3; })).orElseThrow();
        return new AvailabilityResponse(entries, now, cache, seoulResult.issue() != null ? seoulResult.issue() : tsResult.issue());
    }

    private AvailabilityResponse.Entry entry(UUID id, SeoulMappingRepository.Link link,
                                              AvailabilitySnapshotService.Result result, Instant now) {
        if (link == null) return AvailabilityResponse.Entry.unavailable(id, UNLINKED);
        var snapshot = result.snapshot();
        if (snapshot == null) return AvailabilityResponse.Entry.unavailable(id, result.issue() == null ? UNKNOWN : ERROR);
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
            freshUntil, usableUntil, "OA-21709", null);
    }

    private AvailabilityResponse.Entry tsEntry(UUID id, TsMappingRepository.Link link, AvailabilitySnapshotService.Result result, Instant now) {
        String source = "TS-15099883";
        var snapshot = result.snapshot();
        if (snapshot == null) return AvailabilityResponse.Entry.unavailable(id, result.issue() == null ? UNKNOWN : ERROR, source);
        var row = snapshot.reports().get(link.code());
        var expires = snapshot.fetchedAt().plus(policy.retainFor());
        if (row == null || !row.valid() || row.total() != link.total() || !expires.isAfter(now)) {
            return AvailabilityResponse.Entry.unavailable(id, UNKNOWN, source);
        }
        return new AvailabilityResponse.Entry(id, REPORTED, AvailabilityResponse.Freshness.UNKNOWN, row.total(),
            null, null, null, null, snapshot.fetchedAt(), null, expires, source, row.available());
    }
    private static AvailabilitySnapshotService.Result resolve(AvailabilitySnapshotService source, boolean refresh) {
        return refresh ? source.get() : source.peek();
    }
    private boolean validCounts(SeoulRow row) {
        return ("1".equals(row.linked()) || "2".equals(row.linked()) || "3".equals(row.linked()))
            && row.occupied() != null && row.occupied() >= 0 && row.occupied() <= row.total();
    }
}
