package com.parkpredict.api.availability;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.*;

class TsParkingSourceTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void preservesZeroAndRejectsNullNegativeAndOversizedCounts() {
        assertThat(TsParkingSource.live(JSON.readTree("""
            {"pkfc_ParkingLots_total":"42","pkfc_Available_ParkingLots_total":"0"}
            """))).isEqualTo(new TsParkingSource.Live(42, 0));
        assertThat(TsParkingSource.live(JSON.readTree("""
            {"pkfc_ParkingLots_total":"42"}
            """)).valid()).isFalse();
        assertThat(new TsParkingSource.Live(0, 0).valid()).isFalse();
        assertThat(new TsParkingSource.Live(42, -1).valid()).isFalse();
        assertThat(new TsParkingSource.Live(42, 43).valid()).isFalse();
    }

    @Test
    void readsDirectEnvelopeAndClassifiesInternalErrors() {
        assertThat(TsParkingSource.response(JSON, bytes("{\"resultCode\":\"0\"}")).isObject()).isTrue();
        assertThatThrownBy(() -> TsParkingSource.response(JSON, bytes("{\"resultCode\":\"30\"}")))
            .isInstanceOfSatisfying(SeoulParkingSource.Failure.class,
                failure -> assertThat(failure.issue).isEqualTo(AvailabilityResponse.Issue.SOURCE_AUTH));
        assertThatThrownBy(() -> TsParkingSource.response(JSON, bytes("{\"resultCode\":\"22\"}")))
            .isInstanceOfSatisfying(SeoulParkingSource.Failure.class,
                failure -> assertThat(failure.issue).isEqualTo(AvailabilityResponse.Issue.SOURCE_LIMIT));
    }

    @Test
    void rejectsIncompleteOrDuplicatePagesBeforeReturningSnapshot() {
        String op = "PrkRealtimeInfo";
        var first = page(1, "{\"prk_center_id\":\"first\"}");
        var second = page(2, "{\"prk_center_id\":\"second\"}");
        assertThat(TsParkingSource.collect(op, 1, 2, (number, size) -> number == 1 ? first : second,
            TsParkingSource::live)).containsOnlyKeys("first", "second");
        for (var bad : List.of(page(2, ""), page(2, "{\"prk_center_id\":\"first\"}"))) {
            assertThatThrownBy(() -> TsParkingSource.collect(op, 1, 2, (number, size) -> number == 1 ? first : bad,
                TsParkingSource::live)).isInstanceOfSatisfying(SeoulParkingSource.Failure.class,
                    failure -> assertThat(failure.issue).isEqualTo(AvailabilityResponse.Issue.INCOMPLETE_SNAPSHOT));
        }
    }

    @Test
    void requiresUniqueAddressMatchesAndSameCapacityAcrossAllInputs() {
        String address = "서울특별시 종로구 테스트길 1";
        var one = new SeoulMappingRepository.National(UUID.randomUUID(), "공영 주차장", address, null, null, 42, null, null, "one");
        var two = new SeoulMappingRepository.National(UUID.randomUUID(), "공영 주차장", address, null, null, 42, null, null, "two");
        var source = new TsParkingSource.Facility("공영주차장", address, "서울특별시", "종로구", "공영", 42);
        var facilities = Map.of("first", source, "second", source);
        var reported = new TsParkingSource.Live(42, 0);
        assertThat(TsFacilityMatcher.assess(facilities, Map.of("first", reported), List.of(one)).matches()).hasSize(1);
        assertThat(TsFacilityMatcher.assess(facilities, Map.of("first", reported), List.of(one, two)).matches()).isEmpty();
        assertThat(TsFacilityMatcher.assess(facilities, Map.of("first", reported, "second", reported), List.of(one)).matches()).isEmpty();
        assertThat(TsFacilityMatcher.assess(facilities, Map.of("first", new TsParkingSource.Live(41, 0)), List.of(one)).matches()).isEmpty();
    }

    private static byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }

    private static tools.jackson.databind.JsonNode page(int number, String entries) {
        return JSON.readTree("{\"pageNo\":" + number + ",\"numOfRows\":1,\"totalCount\":2,\"PrkRealtimeInfo\":[" + entries + "]}");
    }
}
