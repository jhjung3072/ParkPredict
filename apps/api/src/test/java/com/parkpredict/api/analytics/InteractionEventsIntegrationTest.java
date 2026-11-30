package com.parkpredict.api.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.MeterRegistry;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.AlterConfigOp;
import org.apache.kafka.clients.admin.ConfigEntry;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.config.ConfigResource;
import org.apache.kafka.common.serialization.ByteArrayDeserializer;
import org.apache.kafka.common.serialization.ByteArraySerializer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "parkpredict.analytics.enabled=true", "spring.kafka.listener.concurrency=2",
    "SEOUL_PARKING_REALTIME_API_KEY=", "TS_PARKING_SERVICE_KEY=", "KAKAO_REST_API_KEY="
})
@ActiveProfiles("test")
@Testcontainers
class InteractionEventsIntegrationTest {
    private static final String GROUP = "parkpredict-interaction-analytics-v1";
    private static final String REPLAY_TEST = "parkpredict.analytics-replay-test";
    private static final String LOT = "03cd9b23-5aac-45ab-88f0-aaa60e9379dd";
    private static final String ANALYTICS = "/api/v1/analytics/events";
    private static final String LOTS = "/api/v1/parking-lots";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Container
    static final KafkaContainer kafka = new KafkaContainer(DockerImageName.parse("apache/kafka:4.4.0"
        + "@sha256:833b867a9585a141da455dc2b57431c65cbccb27f11c91f694444cca9f777e0f").asCompatibleSubstituteFor("apache/kafka"))
        .withEnv("KAFKA_AUTO_CREATE_TOPICS_ENABLE", "false");

    @Container @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse(
        "postgis/postgis@sha256:57e61cca60b05756e56da5979c23f8360c13d3eb18d1cfbd9e44c467c5926c87"
    ).asCompatibleSubstituteFor("postgres"));
    @Container @ServiceConnection(name = "redis")
    static final GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse(
        "redis@sha256:56a1737794e36c3ebe8a4544a8ab421af3ab1a6488fb2238aec228c404933fed"
    )).withExposedPorts(6379);

    @DynamicPropertySource
    static void broker(DynamicPropertyRegistry registry) {
        registry.add("spring.kafka.bootstrap-servers", kafka::getBootstrapServers);
    }

    private static Admin admin;
    private static KafkaProducer<byte[], byte[]> producer;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired InteractionEventCodec codec;
    @Autowired InteractionEventProcessor processor;
    @Autowired KafkaListenerEndpointRegistry listeners;
    @Autowired MeterRegistry meters;

    @BeforeAll
    static void provision() throws Exception {
        admin = Admin.create(Map.of("bootstrap.servers", kafka.getBootstrapServers()));
        admin.createTopics(List.of(new NewTopic(InteractionKafka.TOPIC, 3, (short) 1),
            new NewTopic(InteractionKafka.DLT, 3, (short) 1), new NewTopic(REPLAY_TEST, 1, (short) 1))).all().get(15, TimeUnit.SECONDS);
        producer = new KafkaProducer<>(Map.of("bootstrap.servers", kafka.getBootstrapServers(), "acks", "all"),
            new ByteArraySerializer(), new ByteArraySerializer());
    }

    @AfterAll
    static void closeClients() {
        if (producer != null) producer.close(Duration.ofSeconds(3));
        if (admin != null) admin.close(Duration.ofSeconds(3));
    }

    @Test
    void validatesHttpAndStoresAckedEventsWithDuplicateAndConflict() throws Exception {
        var id = UUID.randomUUID();
        var body = selection(id, "LIST");
        assertThat(request(ANALYTICS, " ".repeat(4097)).statusCode()).isEqualTo(413);
        for (var invalid : List.of(body.replace("LIST", "INJECTED"),
            body.replace("\"source\":\"LIST\"", "\"source\":\"LIST\",\"searchQuery\":\"synthetic-private-input\""),
            body.replace("\"source\":\"LIST\"", "\"source\":0"),
            body.replace("\"source\":\"LIST\"", "\"source\":\"LIST\",\"source\":\"MAP\""),
            body.replace("\"schemaVersion\":1", "\"schemaVersion\":2"),
            body.replace("\"schemaVersion\":1", "\"schemaVersion\":1.0"),
            body.replace("\"schemaVersion\":1", "\"schemaVersion\":\"1\""),
            body.replaceFirst("\"occurredAt\":\"[^\"]+\"", "\"occurredAt\":\"1901-01-01T00:00:00Z\""))) {
            var reply = request(ANALYTICS, invalid);
            assertThat(reply.statusCode()).isEqualTo(400);
            assertThat(reply.body()).contains("INVALID_EVENT").doesNotContain("synthetic-private-input");
        }
        var reply = request(ANALYTICS, body);
        assertThat(reply.statusCode()).isEqualTo(202);
        assertThat(JSON.readTree(reply.body()).path("eventId").asString()).isEqualTo(id.toString());
        var duplicateCount = count("consume", "DUPLICATE");
        assertThat(request(ANALYTICS, body).statusCode()).isEqualTo(202);
        assertThat(request(ANALYTICS, body.replace("LIST", "MAP")).statusCode()).isEqualTo(202);
        await(() -> rows(id) == 1 && count("consume", "DUPLICATE") > duplicateCount);
        var letter = dlt("EVENT_ID_CONFLICT", id);
        assertThat(letter.path("processingAttempts").asInt()).isOne();
        assertThat(letter.path("event").isNull()).isTrue();
        assertThat(jdbc.queryForObject("SELECT payload->>'source' FROM interaction_event WHERE event_id = ?", String.class, id))
            .isEqualTo("LIST");
        await(() -> committed(letter.path("sourcePartition").asInt()) > letter.path("sourceOffset").asLong());
    }

    @Test
    void malformedBrokerRecordsAreRedactedAndSkippedOnlyAfterDltAck() throws Exception {
        var id = UUID.randomUUID();
        var record = producer.send(new ProducerRecord<>(InteractionKafka.TOPIC, key(id),
            "synthetic-private-kafka-value".getBytes(StandardCharsets.US_ASCII))).get(5, TimeUnit.SECONDS);
        var letter = dlt("INVALID_EVENT", id);
        assertThat(letter.path("processingAttempts").asInt()).isOne();
        assertThat(letter.path("sourceOffset").asLong()).isEqualTo(record.offset());
        assertThat(letter.toString()).doesNotContain("synthetic-private-kafka-value", "stackTrace");
        await(() -> committed(record.partition()) > record.offset());
        assertThat(rows(id)).isZero();
    }

    @Test
    void databaseRetriesThenQuarantinesAndCanReplayWhenTheDltWriteRecovers() throws Exception {
        var retried = UUID.randomUUID();
        var failed = UUID.randomUUID();
        jdbc.execute("CREATE SEQUENCE analytics_test_attempt");
        jdbc.execute("""
            CREATE FUNCTION analytics_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.event_id = '%s'::uuid OR
                   (NEW.event_id = '%s'::uuid AND nextval('analytics_test_attempt') = 1) THEN
                    RAISE EXCEPTION 'synthetic transaction failure' USING ERRCODE = '40001';
                END IF;
                RETURN NEW;
            END $$;
            """.formatted(failed, retried));
        jdbc.execute("CREATE TRIGGER analytics_test_fault BEFORE INSERT ON interaction_event FOR EACH ROW EXECUTE FUNCTION analytics_test_failure()");
        try {
            var retries = meters.counter("parkpredict.analytics.retry").count();
            assertThat(request(ANALYTICS, selection(retried, "MAP")).statusCode()).isEqualTo(202);
            await(() -> rows(retried) == 1);
            assertThat(meters.counter("parkpredict.analytics.retry").count()).isGreaterThan(retries);

            var failures = dltFailures();
            limitDlt("100");
            var original = producer.send(new ProducerRecord<>(InteractionKafka.TOPIC, key(failed), codec.write(
                codec.readInput(selection(failed, "LIST").getBytes(StandardCharsets.UTF_8), Instant.now()))))
                .get(5, TimeUnit.SECONDS);
            await(() -> dltFailures() > failures);
            assertThat(committed(original.partition())).isLessThanOrEqualTo(original.offset());
            assertThat(rows(failed)).isZero();

            limitDlt("16384");
            var letter = dlt("PROCESSING_FAILURE", failed);
            assertThat(letter.path("processingAttempts").asInt()).isEqualTo(3);
            assertThat(letter.toString()).doesNotContain("synthetic transaction failure", "stackTrace");
            await(() -> committed(original.partition()) > original.offset());
            jdbc.execute("ALTER TABLE interaction_event DISABLE TRIGGER analytics_test_fault");
            producer.send(new ProducerRecord<>(InteractionKafka.TOPIC, key(failed), JSON.writeValueAsBytes(letter.path("event"))))
                .get(5, TimeUnit.SECONDS);
            await(() -> rows(failed) == 1);
        } finally {
            limitDlt("16384");
            jdbc.execute("DROP TRIGGER analytics_test_fault ON interaction_event");
            jdbc.execute("DROP FUNCTION analytics_test_failure()");
            jdbc.execute("DROP SEQUENCE analytics_test_attempt");
        }
    }

    @Test
    void restartReplaysDatabaseCommitWhenTheConsumerClosedBeforeCommittingOffset() throws Exception {
        var id = UUID.randomUUID();
        byte[] body = codec.write(codec.readInput(selection(id, "LIST").getBytes(StandardCharsets.UTF_8), Instant.now()));
        var sent = producer.send(new ProducerRecord<>(REPLAY_TEST, key(id), body)).get(5, TimeUnit.SECONDS);
        var partition = new TopicPartition(REPLAY_TEST, sent.partition());
        var replayGroup = GROUP + "-replay";
        try (var first = consumer(replayGroup)) {
            first.subscribe(List.of(REPLAY_TEST));
            var record = find(first, r -> r.offset() == sent.offset());
            assertThat(processor.process(codec.readRecord(record.value(), Instant.now()), record))
                .isEqualTo(InteractionEventProcessor.Result.STORED);
            assertThat(rows(id)).isOne();
            assertThat(first.committed(java.util.Set.of(partition)).get(partition)).isNull();
        }
        try (var restarted = consumer(replayGroup)) {
            restarted.subscribe(List.of(REPLAY_TEST));
            var record = find(restarted, r -> r.offset() == sent.offset());
            assertThat(processor.process(codec.readRecord(record.value(), Instant.now()), record))
                .isEqualTo(InteractionEventProcessor.Result.DUPLICATE);
            restarted.commitSync();
            assertThat(restarted.committed(java.util.Set.of(partition)).get(partition).offset()).isEqualTo(sent.offset() + 1);
        }
        assertThat(rows(id)).isOne();
    }

    @Test
    void brokerOutageKeepsCoreAvailableAndConsumerResumesWithRebalance() throws Exception {
        seedParkingLot();
        var listener = listeners.getListenerContainer(InteractionKafka.LISTENER);
        assertThat(listener).isNotNull();
        await(() -> memberCount() == 2);
        assertThat(request("/actuator/health/analytics", null).statusCode()).isEqualTo(200);

        try (var third = consumer(GROUP)) {
            third.subscribe(List.of(InteractionKafka.TOPIC));
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (third.assignment().isEmpty() && System.nanoTime() < deadline) third.poll(Duration.ofMillis(200));
            assertThat(third.assignment()).hasSize(1);
            assertThat(admin.describeConsumerGroups(List.of(GROUP)).all().get(3, TimeUnit.SECONDS).get(GROUP).members()).hasSize(3);
        }
        await(() -> memberCount() == 2);

        var docker = DockerClientFactory.instance().client();
        docker.pauseContainerCmd(kafka.getContainerId()).exec();
        try {
            assertThat(request("/actuator/health/core", null).statusCode()).isEqualTo(200);
            assertThat(request("/actuator/health/analytics", null).statusCode()).isEqualTo(503);
            var failed = request(ANALYTICS, selection(UUID.randomUUID(), "LIST"));
            assertThat(failed.statusCode()).isEqualTo(503);
            assertThat(failed.body()).contains("PUBLISH_UNCONFIRMED");
            assertCoreEndpoints();
        } finally {
            docker.unpauseContainerCmd(kafka.getContainerId()).exec();
        }

        assertCoreEndpoints();
        var recovered = UUID.randomUUID();
        await(() -> requestUnchecked("/actuator/health/analytics", null) == 200);
        assertThat(request(ANALYTICS, selection(recovered, "LIST")).statusCode()).isEqualTo(202);
        await(() -> rows(recovered) == 1);
    }

    private void seedParkingLot() {
        jdbc.update("""
            INSERT INTO parking_lot(id,source_code,external_id,name,fee_type,location_status,location,reference_date)
            VALUES (?::uuid,'kr-standard-15012896','analytics-test','Synthetic parking lot','FREE','VALID',
                    ST_SetSRID(ST_MakePoint(126.978,37.5665),4326),CURRENT_DATE)
            ON CONFLICT DO NOTHING
            """, LOT);
    }

    private void assertCoreEndpoints() throws Exception {
        assertThat(request(LOTS + "?limit=20", null).statusCode()).isEqualTo(200);
        assertThat(request(LOTS + "/map?west=126&south=37&east=127&north=38&limit=20", null).statusCode()).isEqualTo(200);
        assertThat(request(LOTS + "/nearby?longitude=126.978&latitude=37.5665&radiusM=500", null).statusCode()).isEqualTo(200);
        assertThat(request(LOTS + "/" + LOT, null).statusCode()).isEqualTo(200);
        String ids = "{\"ids\":[\"" + LOT + "\"]";
        assertThat(request(LOTS + "/availability/query", ids + "}").statusCode()).isEqualTo(200);
        String terms = ids + ",\"arrivalAt\":\"2026-12-01T02:00:00Z\",\"durationMinutes\":60";
        assertThat(request(LOTS + "/fee-estimates/query", terms + "}").statusCode()).isEqualTo(200);
        assertThat(request(LOTS + "/recommendations/query", terms
            + ",\"destination\":{\"longitude\":126.978,\"latitude\":37.5665},\"radiusMeters\":500,\"mode\":\"DISTANCE\",\"partialScope\":false}")
            .statusCode()).isEqualTo(200);
    }

    private HttpResponse<String> request(String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(7));
        if (body != null) request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private int requestUnchecked(String path, String body) {
        try { return request(path, body).statusCode(); }
        catch (Exception e) { throw new AssertionError(e); }
    }

    private String selection(UUID id, String source) {
        return """
            {"eventId":"%s","eventType":"PARKING_SELECTED","schemaVersion":1,"occurredAt":"%s",
             "payload":{"parkingLotId":"%s","source":"%s"}}
            """.formatted(id, Instant.now().truncatedTo(ChronoUnit.MILLIS), LOT, source);
    }

    private static byte[] key(UUID id) { return id.toString().getBytes(StandardCharsets.US_ASCII); }

    private Integer rows(UUID id) {
        return jdbc.queryForObject("SELECT count(*) FROM interaction_event WHERE event_id = ?", Integer.class, id);
    }

    private double count(String instrument, String outcome) {
        return meters.counter("parkpredict.analytics." + instrument, "outcome", outcome).count();
    }

    private double dltFailures() {
        return meters.counter("parkpredict.analytics.dlt", "outcome", "UNCONFIRMED", "reason", "PROCESSING_FAILURE").count();
    }

    private long committed(int partition) {
        try {
            var value = admin.listConsumerGroupOffsets(GROUP).partitionsToOffsetAndMetadata().get(3, TimeUnit.SECONDS)
                .get(new TopicPartition(InteractionKafka.TOPIC, partition));
            return value == null ? -1 : value.offset();
        } catch (Exception e) { throw new AssertionError(e); }
    }

    private int memberCount() {
        try { return admin.describeConsumerGroups(List.of(GROUP)).all().get(3, TimeUnit.SECONDS).get(GROUP).members().size(); }
        catch (Exception e) { throw new AssertionError(e); }
    }

    private void limitDlt(String bytes) throws Exception {
        var topic = new ConfigResource(ConfigResource.Type.TOPIC, InteractionKafka.DLT);
        admin.incrementalAlterConfigs(Map.of(topic, List.of(new AlterConfigOp(
            new ConfigEntry("max.message.bytes", bytes), AlterConfigOp.OpType.SET)))).all().get(5, TimeUnit.SECONDS);
    }

    private JsonNode dlt(String reason, UUID id) {
        try (var reader = consumer(GROUP + "-inspect-" + id)) {
            reader.assign(List.of(new TopicPartition(InteractionKafka.DLT, 0), new TopicPartition(InteractionKafka.DLT, 1),
                new TopicPartition(InteractionKafka.DLT, 2)));
            reader.seekToBeginning(reader.assignment());
            var record = find(reader, item -> {
                var letter = JSON.readTree(item.value());
                return letter.path("reason").asString().equals(reason) && letter.path("eventId").asString().equals(id.toString());
            });
            return JSON.readTree(record.value());
        }
    }

    private static KafkaConsumer<byte[], byte[]> consumer(String group) {
        return new KafkaConsumer<>(Map.of("bootstrap.servers", kafka.getBootstrapServers(), "group.id", group,
            "auto.offset.reset", "earliest", "enable.auto.commit", false, "allow.auto.create.topics", false),
            new ByteArrayDeserializer(), new ByteArrayDeserializer());
    }

    private static ConsumerRecord<byte[], byte[]> find(KafkaConsumer<byte[], byte[]> consumer,
            java.util.function.Predicate<ConsumerRecord<byte[], byte[]>> match) {
        var until = System.nanoTime() + Duration.ofSeconds(25).toNanos();
        while (System.nanoTime() < until) {
            for (var record : consumer.poll(Duration.ofMillis(200))) if (match.test(record)) return record;
        }
        throw new AssertionError("Expected Kafka record did not arrive");
    }

    private static void await(BooleanSupplier condition) throws Exception {
        var deadline = System.nanoTime() + Duration.ofSeconds(25).toNanos();
        while (System.nanoTime() < deadline) {
            if (condition.getAsBoolean()) return;
            Thread.sleep(100);
        }
        assertThat(condition.getAsBoolean()).isTrue();
    }
}
