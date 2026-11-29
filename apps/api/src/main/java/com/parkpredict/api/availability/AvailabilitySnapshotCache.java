package com.parkpredict.api.availability;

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

    AvailabilitySnapshotCache(StringRedisTemplate redis, ObjectMapper json) {
        this.redis = redis;
        this.json = json;
    }

    Read read() {
        String value = redis.opsForValue().get(SNAPSHOT);
        if (value == null) return new Read(null, false);
        try {
            var snapshot = json.readValue(value, SeoulRow.Snapshot.class);
            return snapshot != null && snapshot.cachedAt() != null ? new Read(snapshot, false) : new Read(null, true);
        } catch (RuntimeException error) {
            return new Read(null, true);
        }
    }

    Optional<AvailabilityResponse.Issue> coolingDown() {
        var value = redis.opsForValue().get(THROTTLE);
        if (value == null) return Optional.empty();
        try {
            return Optional.of(AvailabilityResponse.Issue.valueOf(value));
        } catch (IllegalArgumentException failure) {
            return Optional.of(AvailabilityResponse.Issue.CACHE_INVALID);
        }
    }

    boolean tryLock(String id, Duration lease) {
        return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(LOCK, id, lease));
    }

    boolean publish(String id, SeoulRow.Snapshot snapshot, Duration ttl) {
        var cached = new SeoulRow.Snapshot(snapshot.fetchedAt(), snapshot.rows(), Instant.now());
        return Long.valueOf(1).equals(redis.execute(PUBLISH, List.of(LOCK, SNAPSHOT, THROTTLE),
            id, json.writeValueAsString(cached), String.valueOf(ttl.toMillis())));
    }

    boolean fail(String id, AvailabilityResponse.Issue issue, Duration ttl) {
        return Long.valueOf(1).equals(redis.execute(FAIL, List.of(LOCK, THROTTLE), id, issue.name(), String.valueOf(ttl.toMillis())));
    }

    boolean release(String id) {
        return Long.valueOf(1).equals(redis.execute(RELEASE, List.of(LOCK), id));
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
