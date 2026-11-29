package com.parkpredict.api.availability;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SeoulFacilityMatcherTest {
    static final String ADDR = "중구 태평로1가 20-1";
    static final UUID ID = UUID.fromString("a0000000-0000-4000-8000-000000000001");

    static SeoulRow guide(String code, Double longitude, Double latitude) {
        return new SeoulRow(code, "시민 공영주차장", "서울시 " + ADDR, "NW", 42, null, null, null, longitude, latitude);
    }

    @Test
    void usesNameAddressTypeCapacityAndCoordinatesWithKoreanNormalization() {
        var realtime = SeoulRow.read(SeoulParkingSourceTest.JSON.readTree(SeoulParkingSourceTest.liveRow(177777, "0")), true);
        var guide = guide("177777", 126.978, 37.5665);
        var summary = SeoulFacilityMatcher.assess(Map.of(guide.code(), guide), List.of(realtime),
            List.of(national(ID, "서울특별시 " + ADDR, 126.978, 37.5665)));
        assertThat(summary.commonCodes()).isOne();
        assertThat(summary.accepted()).hasSize(1);
        assertThat(summary.accepted().getFirst().method()).isEqualTo("EXACT_ADDRESS_AND_COORDINATES");
        assertThat(SeoulFacilityMatcher.address(ADDR)).isNotEqualTo(SeoulFacilityMatcher.address("중구 태평로1가 201"));
    }

    @Test
    void ambiguousCandidatesAndMultipleCodesAreNeverAutoLinked() {
        var realtime = SeoulRow.read(SeoulParkingSourceTest.JSON.readTree(SeoulParkingSourceTest.liveRow(177777, "0")), true);
        var second = SeoulRow.read(SeoulParkingSourceTest.JSON.readTree(SeoulParkingSourceTest.liveRow(177778, "0")), true);
        var guide = Map.of("177777", guide("177777", 0.0, 0.0), "177778", guide("177778", 0.0, 0.0));
        var lot = national(ID, ADDR, null, null);
        var duplicate = national(UUID.randomUUID(), ADDR, null, null);
        assertThat(SeoulFacilityMatcher.assess(guide, List.of(realtime), List.of(lot, duplicate)).review())
            .extracting(SeoulFacilityMatcher.Review::reason).containsExactly("MULTIPLE_NATIONAL_MATCHES");
        assertThat(SeoulFacilityMatcher.assess(guide, List.of(realtime, second), List.of(lot)).review())
            .extracting(SeoulFacilityMatcher.Review::reason).containsExactly("MULTIPLE_LIVE_CODES", "MULTIPLE_LIVE_CODES");
    }

    @Test
    void refusesInvalidFarAndUnrelatedCoordinatesAndSupportsVerifiedMissingCoordinates() {
        var realtime = SeoulRow.read(SeoulParkingSourceTest.JSON.readTree(SeoulParkingSourceTest.liveRow(177777, "0")), true);
        var lot = List.of(national(ID, ADDR, 126.978, 37.5665));
        assertThat(SeoulFacilityMatcher.assess(Map.of("177777", guide("177777", 1.0, 0.0)), List.of(realtime), lot).review())
            .extracting(SeoulFacilityMatcher.Review::reason).containsExactly("INVALID_COORDINATE");
        assertThat(SeoulFacilityMatcher.assess(Map.of("177777", guide("177777", 126.99, 37.5665)), List.of(realtime), lot).review())
            .extracting(SeoulFacilityMatcher.Review::reason).containsExactly("COORDINATE_MISMATCH");
        assertThat(SeoulFacilityMatcher.assess(Map.of("177777", guide("177777", 0.0, 0.0)), List.of(realtime), lot).accepted())
            .extracting(SeoulMappingRepository.Match::method).containsExactly("EXACT_ADDRESS");
    }

    private static SeoulMappingRepository.National national(UUID id, String address, Double longitude, Double latitude) {
        return new SeoulMappingRepository.National(id, "시민 공영주차장", null, address, "OFF_STREET", 42, longitude, latitude, "hash");
    }
}
