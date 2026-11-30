package com.parkpredict.api.analytics;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.stereotype.Component;
import org.springframework.context.ApplicationContext;
import org.springframework.web.context.WebApplicationContext;

@Component("analyticsKafka")
class AnalyticsKafkaHealth implements HealthIndicator {
    private final Admin admin;

    AnalyticsKafkaHealth(KafkaAdmin kafka, ApplicationContext context,
                         @Value("${parkpredict.analytics.enabled}") boolean enabled) {
        if (enabled && context instanceof WebApplicationContext) {
            var properties = new HashMap<>(kafka.getConfigurationProperties());
            properties.put(AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 550);
            properties.put(AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 500);
            properties.put(AdminClientConfig.METADATA_RECOVERY_STRATEGY_CONFIG, "none");
            admin = Admin.create(properties);
        } else {
            admin = null;
        }
    }

    @Override
    public Health health() {
        if (admin == null) return Health.unknown().build();
        try {
            var topics = admin.describeTopics(List.of(InteractionKafka.TOPIC, InteractionKafka.DLT))
                .allTopicNames().get(600, TimeUnit.MILLISECONDS);
            boolean ready = topics.values().stream().allMatch(topic -> topic.partitions().size() == 3
                && topic.partitions().stream().allMatch(partition -> partition.leader() != null && !partition.leader().isEmpty()));
            return ready ? Health.up().build() : Health.status("DEGRADED").build();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Health.status("DEGRADED").build();
        } catch (ExecutionException | TimeoutException e) {
            return Health.status("DEGRADED").build();
        }
    }

    Admin client() { return admin; }

    @jakarta.annotation.PreDestroy
    void stop() {
        if (admin != null) admin.close(Duration.ofMillis(600));
    }
}
