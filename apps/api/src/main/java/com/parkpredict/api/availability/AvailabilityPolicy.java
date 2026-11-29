package com.parkpredict.api.availability;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("parkpredict.availability")
record AvailabilityPolicy(
    @DefaultValue("5m") Duration refreshAfter,
    @DefaultValue("10m") Duration freshFor,
    @DefaultValue("15m") Duration retainFor,
    @DefaultValue("12s") Duration lockFor,
    @DefaultValue("1100ms") Duration waitForRefresh,
    @DefaultValue("30s") Duration retryAfterFailure,
    @DefaultValue("9s") Duration sourceBudget,
    @DefaultValue("2300ms") Duration requestTimeout
) {
    AvailabilityPolicy {
        if (java.util.stream.Stream.of(refreshAfter, freshFor, retainFor, lockFor, waitForRefresh,
                retryAfterFailure, sourceBudget, requestTimeout).anyMatch(value -> value.isZero() || value.isNegative())
            || refreshAfter.compareTo(freshFor) > 0 || freshFor.compareTo(retainFor) >= 0
            || sourceBudget.plusSeconds(1).compareTo(lockFor) >= 0
            || waitForRefresh.compareTo(lockFor) >= 0 || requestTimeout.compareTo(sourceBudget) > 0) {
            throw new IllegalArgumentException("Invalid parking availability durations");
        }
    }
}
