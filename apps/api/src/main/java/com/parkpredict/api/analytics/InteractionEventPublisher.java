package com.parkpredict.api.analytics;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

@Service
@ConditionalOnProperty(prefix = "parkpredict.analytics", name = "enabled", havingValue = "true")
@ConditionalOnWebApplication
class InteractionEventPublisher {
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(8, 8, 0L, TimeUnit.MILLISECONDS,
        new SynchronousQueue<>(), Thread.ofPlatform().name("analytics-publish-", 0).daemon().factory());
    private final KafkaTemplate<byte[], byte[]> kafka;
    private final InteractionEventCodec codec;
    private final MeterRegistry metrics;

    InteractionEventPublisher(KafkaTemplate<byte[], byte[]> kafka, InteractionEventCodec codec, MeterRegistry metrics) {
        this.kafka = kafka;
        this.codec = codec;
        this.metrics = metrics;
    }

    CompletableFuture<Outcome> publish(InteractionEvent event) {
        var sample = Timer.start(metrics);
        var result = new CompletableFuture<Outcome>();
        try {
            workers.execute(() -> result.complete(send(event)));
        } catch (RejectedExecutionException e) {
            result.complete(Outcome.BUSY);
        }
        return result.completeOnTimeout(Outcome.UNCONFIRMED, 3200, TimeUnit.MILLISECONDS).thenApply(outcome -> {
            metrics.counter("parkpredict.analytics.publish", "outcome", outcome.name()).increment();
            sample.stop(metrics.timer("parkpredict.analytics.publish.duration", "outcome", outcome.name()));
            return outcome;
        });
    }

    private Outcome send(InteractionEvent event) {
        try {
            kafka.send(InteractionKafka.TOPIC, event.eventId().getBytes(StandardCharsets.US_ASCII), codec.write(event))
                .get(2650, TimeUnit.MILLISECONDS);
            return Outcome.ACCEPTED;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Outcome.UNCONFIRMED;
        } catch (ExecutionException | TimeoutException | RuntimeException e) {
            return Outcome.UNCONFIRMED;
        }
    }

    @PreDestroy
    void stop() { workers.shutdownNow(); }

    enum Outcome { ACCEPTED, BUSY, UNCONFIRMED }
}
