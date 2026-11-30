package com.parkpredict.api.observability;

import io.micrometer.core.instrument.FunctionCounter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.Objects;
import org.springframework.context.annotation.Profile;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Profile("monitoring")
@Component
class DatabaseCacheMeters {
    private final JdbcTemplate jdbc;
    private final StringRedisTemplate redis;
    private volatile Database database = Database.MISSING;
    private volatile double redisUp = Double.NaN;
    private volatile double redisMemory = Double.NaN;
    private volatile double databaseUp = Double.NaN;

    DatabaseCacheMeters(JdbcTemplate jdbc, StringRedisTemplate redis, MeterRegistry meters) {
        this.jdbc = jdbc;
        this.redis = redis;
        Gauge.builder("parkpredict.dependency.up", this, value -> value.databaseUp).tag("dependency", "postgres").register(meters);
        Gauge.builder("parkpredict.dependency.up", this, value -> value.redisUp).tag("dependency", "redis").register(meters);
        Gauge.builder("parkpredict.redis.memory.used", this, value -> value.redisMemory).baseUnit("bytes").register(meters);
        Gauge.builder("parkpredict.postgres.connections", this, value -> value.database.connections()).register(meters);
        FunctionCounter.builder("parkpredict.postgres.transactions", this,
            value -> value.database.commits()).tag("outcome", "COMMITTED").register(meters);
        FunctionCounter.builder("parkpredict.postgres.transactions", this,
            value -> value.database.rollbacks()).tag("outcome", "ROLLED_BACK").register(meters);
    }

    @Scheduled(initialDelay = 1000, fixedDelay = 10000)
    void database() {
        try {
            database = Objects.requireNonNull(jdbc.queryForObject("""
                SELECT numbackends, xact_commit, xact_rollback
                FROM pg_stat_database WHERE datname = current_database()
                """, (rs, row) -> new Database(rs.getInt(1), rs.getLong(2), rs.getLong(3))));
            databaseUp = 1;
        } catch (RuntimeException e) {
            database = Database.MISSING;
            databaseUp = 0;
        }
    }

    @Scheduled(initialDelay = 1400, fixedDelay = 10000)
    void redis() {
        try {
            var info = redis.execute((RedisCallback<java.util.Properties>) connection -> connection.serverCommands().info("memory"));
            redisMemory = info == null ? Double.NaN : Long.parseLong(info.getProperty("used_memory"));
            redisUp = info == null ? 0 : 1;
        } catch (RuntimeException e) {
            redisMemory = Double.NaN;
            redisUp = 0;
        }
    }

    private record Database(double connections, double commits, double rollbacks) {
        static final Database MISSING = new Database(Double.NaN, Double.NaN, Double.NaN);
    }
}
