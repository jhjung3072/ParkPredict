package com.parkpredict.api.observability;

import io.micrometer.core.instrument.config.MeterFilter;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

@Profile("monitoring")
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class MonitoringConfiguration {
    private static final Set<String> URI_TEMPLATES = Set.of(
        "/api/v1/parking-lots", "/api/v1/parking-lots/map", "/api/v1/parking-lots/nearby",
        "/api/v1/parking-lots/{id}", "/api/v1/parking-lots/availability/query",
        "/api/v1/parking-lots/fee-estimates/query", "/api/v1/parking-lots/{id}/fee-estimates/series",
        "/api/v1/parking-lots/recommendations/query", "/api/v1/places/search",
        "/api/v1/analytics/events", "/api/v1/analytics/dashboard", "/api/v1/analytics/map"
    );

    @Bean
    MeterFilter boundedHttpUris() {
        return MeterFilter.replaceTagValues("uri", MonitoringConfiguration::route);
    }

    static String route(Object candidate) {
        return candidate instanceof String value && URI_TEMPLATES.contains(value) ? value : "OTHER";
    }
}
