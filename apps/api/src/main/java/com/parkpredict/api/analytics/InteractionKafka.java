package com.parkpredict.api.analytics;

import com.parkpredict.api.observability.SentryFailures;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.ContainerPostProcessor;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.ConcurrentMessageListenerContainer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.util.backoff.FixedBackOff;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "parkpredict.analytics", name = "enabled", havingValue = "true")
@ConditionalOnWebApplication
class InteractionKafka {
    private static final Logger LOG = LoggerFactory.getLogger(InteractionKafka.class);
    static final String TOPIC = "parkpredict.interaction-events.v1";
    static final String DLT = TOPIC + ".DLT";
    static final String LISTENER = "interactionAnalytics";

    private final InteractionEventCodec codec;
    private final InteractionEventProcessor processor;
    private final MeterRegistry metrics;

    InteractionKafka(InteractionEventCodec codec, InteractionEventProcessor processor, MeterRegistry metrics) {
        this.codec = codec;
        this.processor = processor;
        this.metrics = metrics;
    }

    @KafkaListener(id = LISTENER, idIsGroup = false, topics = TOPIC, containerPostProcessor = "interactionAttemptHeaders")
    void onEvent(ConsumerRecord<byte[], byte[]> record) {
        var sample = Timer.start(metrics);
        try {
            if (attempts(record) > 1) metrics.counter("parkpredict.analytics.retry").increment();
            var event = codec.readRecord(record.value(), Instant.now());
            var expectedKey = event.eventId().getBytes(StandardCharsets.US_ASCII);
            if (!Arrays.equals(record.key(), expectedKey)) throw new InteractionEventCodec.InvalidEvent();
            var result = processor.process(event, record);
            metrics.counter("parkpredict.analytics.consume", "outcome", result.name()).increment();
            LOG.debug("Kafka event processed eventId={} outcome={} partition={} offset={}",
                event.eventId(), result, record.partition(), record.offset());
        } catch (RuntimeException e) {
            metrics.counter("parkpredict.analytics.consume", "outcome", "FAILED").increment();
            throw e;
        } finally {
            sample.stop(metrics.timer("parkpredict.analytics.consume.duration"));
        }
    }

    @Bean
    static ContainerPostProcessor<byte[], byte[], ConcurrentMessageListenerContainer<byte[], byte[]>> interactionAttemptHeaders() {
        return container -> container.getContainerProperties().setDeliveryAttemptHeader(true);
    }

    @Bean
    DefaultErrorHandler interactionErrorHandler(KafkaTemplate<byte[], byte[]> kafka) {
        var handler = new DefaultErrorHandler((record, failure) -> recover(kafka, record, failure), new FixedBackOff(250, 2));
        handler.setClassifications(Map.of(
            TransientDataAccessException.class, true,
            RecoverableDataAccessException.class, true,
            DataAccessResourceFailureException.class, true,
            CannotCreateTransactionException.class, true,
            TransactionSystemException.class, true
        ), false);
        return handler;
    }

    private void recover(KafkaTemplate<byte[], byte[]> kafka, ConsumerRecord<?, ?> record, Exception failure) {
        String reason = "PROCESSING_FAILURE";
        InteractionEvent replay = null;
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof InteractionEventProcessor.EventConflict) reason = "EVENT_ID_CONFLICT";
            if (cause instanceof InteractionEventCodec.InvalidEvent) reason = "INVALID_EVENT";
        }
        if (reason.equals("PROCESSING_FAILURE")) {
            try {
                replay = codec.readRecord((byte[]) record.value(), Instant.now());
            } catch (InteractionEventCodec.InvalidEvent e) {
                reason = "INVALID_EVENT";
            }
        }
        byte[] originalKey = (byte[]) record.key();
        String id = originalKey == null || originalKey.length != 36 ? null : new String(originalKey, StandardCharsets.US_ASCII);
        if (id != null && !id.matches(InteractionEvent.UUID_PATTERN)) id = null;
        var entry = new DeadLetter(id, record.topic(), record.partition(), record.offset(), reason, attempts(record), replay);
        var key = id == null ? null : id.getBytes(StandardCharsets.US_ASCII);

        try {
            kafka.send(new ProducerRecord<>(DLT, record.partition(), key, codec.write(entry))).get(2800, TimeUnit.MILLISECONDS);
            metrics.counter("parkpredict.analytics.dlt", "outcome", "STORED", "reason", reason).increment();
            if ("PROCESSING_FAILURE".equals(reason)) SentryFailures.report(SentryFailures.Kind.KAFKA_PROCESSING, failure);
            LOG.warn("Kafka event quarantined eventId={} reason={} partition={} offset={} attempts={}",
                id, reason, record.partition(), record.offset(), entry.processingAttempts());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("DLT_UNCONFIRMED");
        } catch (Exception e) {
            metrics.counter("parkpredict.analytics.dlt", "outcome", "UNCONFIRMED", "reason", reason).increment();
            SentryFailures.report(SentryFailures.Kind.KAFKA_DLT, e);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(250));
            throw new IllegalStateException("DLT_UNCONFIRMED");
        }
    }

    private int attempts(ConsumerRecord<?, ?> record) {
        var attempt = record.headers().lastHeader(KafkaHeaders.DELIVERY_ATTEMPT);
        return attempt == null ? 1 : ByteBuffer.wrap(attempt.value()).getInt();
    }

    record DeadLetter(String eventId, String sourceTopic, int sourcePartition, long sourceOffset,
                      String reason, int processingAttempts, InteractionEvent event) {}
}
