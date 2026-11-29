package com.parkpredict.api.availability;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import static com.parkpredict.api.availability.SeoulMappingRepository.FINGERPRINT;

@Repository
class TsMappingRepository {
    private final NamedParameterJdbcTemplate jdbc;
    TsMappingRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    Map<UUID, Link> lookup(Collection<UUID> ids) {
        return jdbc.query("""
            SELECT m.parking_lot_id, m.source_code, m.total_spaces
            FROM parkpredict.ts_parking_mapping m JOIN parkpredict.parking_lot l ON l.id=m.parking_lot_id
            WHERE m.parking_lot_id IN (:ids) AND m.catalog_fingerprint=%s
            """.formatted(FINGERPRINT), Map.of("ids", ids),
            (rs, i) -> new Link(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3)))
            .stream().collect(Collectors.toMap(Link::id, Function.identity()));
    }

    List<SeoulMappingRepository.National> national() {
        return jdbc.query("""
            SELECT l.id,l.name,l.road_address,l.lot_address,l.total_spaces,%s
            FROM parkpredict.parking_lot l WHERE l.source_code='kr-standard-15012896' AND l.ownership='PUBLIC'
            """.formatted(FINGERPRINT), Map.of(), (rs, i) -> new SeoulMappingRepository.National(rs.getObject(1, UUID.class),
            rs.getString(2), rs.getString(3), rs.getString(4), null, rs.getObject(5,Integer.class), null, null, rs.getString(6)));
    }

    @Transactional
    SeoulMappingRepository.WriteCounts save(List<TsFacilityMatcher.Match> matches, boolean apply) {
        int inserted = 0, unchanged = 0, conflicts = 0;
        for (var match : matches) {
            var lot = match.lot();
            var params = Map.of("id", lot.id(), "code", match.code(), "total", lot.total(),
                "fingerprint", lot.fingerprint(), "at", Timestamp.from(Instant.now()));
            if (apply) inserted += jdbc.update("""
                INSERT INTO parkpredict.ts_parking_mapping (parking_lot_id,source_code,total_spaces,catalog_fingerprint,verified_at)
                SELECT l.id,:code,:total,:fingerprint,:at FROM parkpredict.parking_lot l
                WHERE l.id=:id AND %s=:fingerprint ON CONFLICT DO NOTHING
                """.formatted(FINGERPRINT), params);
            var state = jdbc.queryForObject("""
                SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM parkpredict.parking_lot l WHERE l.id=:id AND %s=:fingerprint) THEN -1
                  WHEN EXISTS (SELECT 1 FROM parkpredict.ts_parking_mapping m WHERE m.parking_lot_id=:id
                    AND m.source_code=:code AND m.catalog_fingerprint=:fingerprint AND m.total_spaces=:total) THEN 1
                  WHEN EXISTS (SELECT 1 FROM parkpredict.ts_parking_mapping m WHERE m.parking_lot_id=:id OR m.source_code=:code) THEN -1
                  ELSE 0 END
                """.formatted(FINGERPRINT), params, Integer.class);
            if (state == 1) unchanged++;
            if (state == -1) conflicts++;
        }
        return new SeoulMappingRepository.WriteCounts(inserted, unchanged - inserted, conflicts);
    }

    record Link(UUID id, String code, int total) {}
}
