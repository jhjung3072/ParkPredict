package com.parkpredict.api.analytics;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.apache.kafka.clients.consumer.OffsetAndMetadata;
import org.apache.kafka.common.TopicPartition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Profile("monitoring")
@Component
class KafkaPipelineMeters {
    private static final Logger LOG = LoggerFactory.getLogger(KafkaPipelineMeters.class);
    private final AnalyticsKafkaHealth kafka;
    private final String group;
    private final Map<TopicPartition, OffsetSpec> partitions;
    private volatile Snapshot snapshot = new Snapshot(Double.NaN, Double.NaN, Map.of());

    KafkaPipelineMeters(AnalyticsKafkaHealth kafka, @Value("${spring.kafka.consumer.group-id}") String group, MeterRegistry meters) {
        this.kafka = kafka;
        this.group = group;
        var specs = new LinkedHashMap<TopicPartition, OffsetSpec>();
        for (int number = 0; number < 3; number++) {
            var partition = new TopicPartition(InteractionKafka.TOPIC, number);
            specs.put(partition, OffsetSpec.latest());
            Gauge.builder("parkpredict.kafka.committed.lag", this, observer -> observer.offsets(partition).lag())
                .tags("group", group, "topic", partition.topic(), "partition", Integer.toString(number)).register(meters);
            Gauge.builder("parkpredict.kafka.committed.offset", this, observer -> observer.offsets(partition).committed())
                .tags("group", group, "topic", partition.topic(), "partition", Integer.toString(number)).register(meters);
            Gauge.builder("parkpredict.kafka.end.offset", this, observer -> observer.offsets(partition).end())
                .tags("topic", partition.topic(), "partition", Integer.toString(number)).register(meters);
        }
        partitions = Map.copyOf(specs);
        Gauge.builder("parkpredict.dependency.up", this, observer -> observer.snapshot.up())
            .tag("dependency", "kafka").register(meters);
        Gauge.builder("parkpredict.kafka.group.members", this, observer -> observer.snapshot.members())
            .tag("group", group).register(meters);
    }

    private Offsets offsets(TopicPartition partition) {
        return snapshot.offsets().getOrDefault(partition, Offsets.MISSING);
    }

    @Scheduled(initialDelay = 1800, fixedDelay = 10000)
    void sample() {
        var admin = kafka.client();
        if (admin == null) return;
        try {
            var endFuture = admin.listOffsets(partitions).all();
            var committedFuture = admin.listConsumerGroupOffsets(group).partitionsToOffsetAndMetadata();
            var groupFuture = admin.describeConsumerGroups(List.of(group)).describedGroups().get(group);
            var end = endFuture.get(800, TimeUnit.MILLISECONDS);
            Map<TopicPartition, OffsetAndMetadata> committed;
            try {
                committed = committedFuture.get(800, TimeUnit.MILLISECONDS);
            } catch (ExecutionException | TimeoutException e) {
                committed = Map.of();
            }
            var offsets = new LinkedHashMap<TopicPartition, Offsets>();
            for (var latest : end.entrySet()) {
                var saved = committed.get(latest.getKey());
                offsets.put(latest.getKey(), new Offsets(saved == null ? Double.NaN : saved.offset(), latest.getValue().offset()));
            }
            double members;
            try {
                members = groupFuture.get(800, TimeUnit.MILLISECONDS).members().size();
            } catch (ExecutionException | TimeoutException e) {
                members = Double.NaN;
            }
            if (snapshot.up() == 0) LOG.info("Kafka monitoring recovered");
            snapshot = new Snapshot(1, members, Map.copyOf(offsets));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException | TimeoutException | RuntimeException e) {
            if (snapshot.up() == 1) LOG.warn("Kafka monitoring temporarily unavailable");
            snapshot = new Snapshot(0, Double.NaN, Map.of());
        }
    }

    private record Snapshot(double up, double members, Map<TopicPartition, Offsets> offsets) {}
    private record Offsets(double committed, double end) {
        static final Offsets MISSING = new Offsets(Double.NaN, Double.NaN);
        double lag() { return Math.max(end - committed, 0); }
    }
}
