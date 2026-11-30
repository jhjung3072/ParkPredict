package com.parkpredict.api.availability;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

@Repository
class AvailabilitySnapshotCache {
    static final String PREFIX = "parkpredict:availability:seoul:v1:";
    static final String SNAPSHOT = PREFIX + "snapshot";
    static final String LOCK = PREFIX + "refresh-lock";
    static final String THROTTLE = PREFIX + "retry-after";

    private static final DefaultRedisScript<Long> PUBLISH = new DefaultRedisScript<>("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('PSETEX', KEYS[2], ARGV[3], ARGV[2])
        redis.call('DEL', KEYS[1], KEYS[3])
        return 1
        """, Long.class);
    private static final DefaultRedisScript<Long> FAIL = new DefaultRedisScript<>("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('PSETEX', KEYS[2], ARGV[3], ARGV[2])
        redis.call('DEL', KEYS[1])
        return 1
        """, Long.class);
    private static final DefaultRedisScript<Long> RELEASE = new DefaultRedisScript<>("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        return redis.call('DEL', KEYS[1])
        """, Long.class);

    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final String prefix;
    private final MeterRegistry meters;
    private final String provider;

    @org.springframework.beans.factory.annotation.Autowired
    AvailabilitySnapshotCache(StringRedisTemplate redis, ObjectMapper json, MeterRegistry meters) {
        this(redis, json, meters, PREFIX, "seoul");
    }

    private AvailabilitySnapshotCache(StringRedisTemplate redis, ObjectMapper json, MeterRegistry meters, String prefix, String provider) {
        this.redis = redis;
        this.json = json;
        this.meters = meters;
        this.prefix = prefix;
        this.provider = provider;
    }

    AvailabilitySnapshotCache forTs() {
        return new AvailabilitySnapshotCache(redis, json, meters, "parkpredict:availability:ts:v1:", "ts");
    }

    Read read() {
        String value;
        try {
            value = redis.opsForValue().get(prefix + "snapshot");
        } catch (DataAccessException failure) {
            countRead("ERROR");
            throw failure;
        }
        if (value == null) {
            countRead("MISS");
            return new Read(null, false);
        }
        try {
            var snapshot = json.readValue(value, SeoulRow.Snapshot.class);
            if (snapshot != null && snapshot.cachedAt() != null) {
                countRead("HIT");
                return new Read(snapshot, false);
            }
        } catch (RuntimeException error) {
            // 동일한 손상 관측으로 처리한다.
        }
        countRead("INVALID");
        return new Read(null, true);
    }

    private void countRead(String result) {
        meters.counter("parkpredict.availability.cache.reads", "provider", provider, "result", result).increment();
    }

    Optional<AvailabilityResponse.Issue> coolingDown() {
        var value = redis.opsForValue().get(prefix + "retry-after");
        if (value == null) return Optional.empty();
        try {
            return Optional.of(AvailabilityResponse.Issue.valueOf(value));
        } catch (IllegalArgumentException failure) {
            return Optional.of(AvailabilityResponse.Issue.CACHE_INVALID);
        }
    }

    boolean tryLock(String id, Duration lease) {
        return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(prefix + "refresh-lock", id, lease));
    }

    boolean publish(String id, SeoulRow.Snapshot snapshot, Duration ttl) {
        var cached = new SeoulRow.Snapshot(snapshot.fetchedAt(), snapshot.rows(), Instant.now(), snapshot.reports());
        return Long.valueOf(1).equals(redis.execute(PUBLISH, List.of(prefix + "refresh-lock", prefix + "snapshot", prefix + "retry-after"),
            id, json.writeValueAsString(cached), String.valueOf(ttl.toMillis())));
    }

    boolean fail(String id, AvailabilityResponse.Issue issue, Duration ttl) {
        return Long.valueOf(1).equals(redis.execute(FAIL, List.of(prefix + "refresh-lock", prefix + "retry-after"), id, issue.name(), String.valueOf(ttl.toMillis())));
    }

    boolean release(String id) {
        return Long.valueOf(1).equals(redis.execute(RELEASE, List.of(prefix + "refresh-lock"), id));
    }

    void releaseQuietly(String id) {
        try {
            release(id);
        } catch (DataAccessException failure) {
            // 연결이 끊겨도 잠금은 Redis TTL에 따라 만료된다.
        }
    }

    record Read(SeoulRow.Snapshot snapshot, boolean corrupt) {}
}
