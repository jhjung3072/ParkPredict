package com.parkpredict.api.availability;

import static com.parkpredict.api.availability.AvailabilityResponse.Cache.*;
import static com.parkpredict.api.availability.AvailabilityResponse.Issue.*;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

@Service
class AvailabilitySnapshotService {
    private final AvailabilitySnapshotCache cache;
    private final Supplier<SeoulRow.Snapshot> source;
    private final AvailabilityPolicy policy;
    private final Clock clock;
    private final AtomicReference<CompletableFuture<Result>> active = new AtomicReference<>();

    @Autowired
    AvailabilitySnapshotService(AvailabilitySnapshotCache cache, SeoulParkingSource source, AvailabilityPolicy policy) {
        this(cache, source, policy, Clock.systemUTC());
    }

    AvailabilitySnapshotService(AvailabilitySnapshotCache cache, SeoulParkingSource source, AvailabilityPolicy policy, Clock clock) {
        this(cache, source::realtime, policy, clock);
    }

    AvailabilitySnapshotService(AvailabilitySnapshotCache cache, Supplier<SeoulRow.Snapshot> source, AvailabilityPolicy policy, Clock clock) {
        this.cache = cache;
        this.source = source;
        this.policy = policy;
        this.clock = clock;
    }

    Result get() {
        SeoulRow.Snapshot cached = null;
        try {
            var read = cache.read();
            cached = read.snapshot();
            if (freshCache(cached)) return new Result(cached, HIT, null);
            var next = new CompletableFuture<Result>();
            var existing = active.compareAndExchange(null, next);
            if (existing != null) return awaitLocal(existing, cached);
            try {
                var result = refresh(cached, read.corrupt());
                next.complete(result);
                return result;
            } catch (RuntimeException failure) {
                next.completeExceptionally(failure);
                throw failure;
            } finally {
                active.compareAndSet(next, null);
            }
        } catch (DataAccessException failure) {
            return fallback(cached, REDIS_UNAVAILABLE);
        }
    }

    Result peek() {
        try {
            var read = cache.read();
            if (read.corrupt()) return new Result(null, NONE, CACHE_INVALID);
            var snapshot = read.snapshot();
            if (snapshot == null) return new Result(null, NONE, null);
            var issue = cache.coolingDown().orElse(null);
            var usable = fallback(snapshot, issue);
            return usable.snapshot() != null && issue == null ? new Result(snapshot, HIT, null) : usable;
        } catch (DataAccessException failure) {
            return new Result(null, NONE, REDIS_UNAVAILABLE);
        }
    }

    private Result refresh(SeoulRow.Snapshot previous, boolean corrupt) {
        var token = UUID.randomUUID().toString();
        if (!cache.tryLock(token, policy.lockFor())) return awaitRedis(previous, corrupt ? CACHE_INVALID : REFRESH_BUSY);
        boolean finalized = false;
        try {
            var current = cache.read().snapshot();
            if (freshCache(current)) return new Result(current, HIT, null);
            var fallback = current != null ? current : previous;
            var cooling = cache.coolingDown();
            if (cooling.isPresent()) return fallback(fallback, cooling.get());
            SeoulRow.Snapshot snapshot;
            try {
                snapshot = source.get();
            } catch (SeoulParkingSource.Failure failure) {
                finalized = cache.fail(token, failure.issue, cooldown(failure));
                return fallback(fallback, failure.issue);
            }
            finalized = cache.publish(token, snapshot, policy.retainFor());
            if (finalized) return new Result(snapshot, REFRESHED, null);
            return awaitRedis(fallback, REFRESH_BUSY);
        } finally {
            if (!finalized) cache.releaseQuietly(token);
        }
    }

    private Result awaitRedis(SeoulRow.Snapshot fallback, AvailabilityResponse.Issue timeout) {
        long deadline = System.nanoTime() + policy.waitForRefresh().toNanos();
        for (long pause = 40; ; pause = Math.min(160, pause * 2)) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) return fallback(fallback, timeout);
            try {
                TimeUnit.NANOSECONDS.sleep(Math.min(remaining, TimeUnit.MILLISECONDS.toNanos(pause)));
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return fallback(fallback, REFRESH_BUSY);
            }
            var read = cache.read();
            if (freshCache(read.snapshot())) return new Result(read.snapshot(), HIT, null);
            var cooling = cache.coolingDown();
            if (cooling.isPresent()) return fallback(fallback, cooling.get());
        }
    }

    private Result awaitLocal(CompletableFuture<Result> current, SeoulRow.Snapshot fallback) {
        try {
            return current.get(policy.waitForRefresh().toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException failure) {
            return fallback(fallback, REFRESH_BUSY);
        } catch (InterruptedException failure) {
            Thread.currentThread().interrupt();
            return fallback(fallback, REFRESH_BUSY);
        } catch (ExecutionException failure) {
            if (failure.getCause() instanceof DataAccessException) return fallback(fallback, REDIS_UNAVAILABLE);
            throw new IllegalStateException("Snapshot coordination failed");
        }
    }

    private boolean freshCache(SeoulRow.Snapshot snapshot) {
        var now = clock.instant();
        return snapshot != null && !snapshot.fetchedAt().isAfter(now)
            && now.isBefore(snapshot.fetchedAt().plus(policy.refreshAfter()));
    }

    private Result fallback(SeoulRow.Snapshot previous, AvailabilityResponse.Issue issue) {
        var now = clock.instant();
        if (previous != null && !previous.fetchedAt().isAfter(now) && now.isBefore(previous.fetchedAt().plus(policy.retainFor()))) {
            return new Result(previous, STALE, issue);
        }
        return new Result(null, NONE, issue);
    }

    private Duration cooldown(SeoulParkingSource.Failure failure) {
        var baseline = switch (failure.issue) {
            case SOURCE_LIMIT, SOURCE_AUTH, SOURCE_UNCONFIGURED -> policy.refreshAfter();
            default -> policy.retryAfterFailure();
        };
        if (failure.retryAfter == null || failure.retryAfter.compareTo(baseline) <= 0) return baseline;
        var maximum = Duration.ofDays(1);
        return failure.retryAfter.compareTo(maximum) > 0 ? maximum : failure.retryAfter;
    }

    record Result(SeoulRow.Snapshot snapshot, AvailabilityResponse.Cache cache, AvailabilityResponse.Issue issue) {}
}
