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

@Repository
class SeoulMappingRepository {
    private static final String FINGERPRINT =
        "md5(jsonb_build_array(l.name,l.road_address,l.lot_address,l.ownership,l.lot_type,l.total_spaces,ST_AsEWKB(l.location))::text)";
    private final NamedParameterJdbcTemplate jdbc;

    SeoulMappingRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    Map<UUID, Link> lookup(Collection<UUID> ids) {
        var sql = """
            SELECT m.parking_lot_id, m.live_code, m.seoul_name, m.seoul_address, m.seoul_type, m.seoul_total_spaces
            FROM parkpredict.parking_source_mapping m
            JOIN parkpredict.parking_lot l ON l.id = m.parking_lot_id
            WHERE m.parking_lot_id IN (:ids) AND m.catalog_fingerprint = %s
            """.formatted(FINGERPRINT);
        return jdbc.query(sql, Map.of("ids", ids), (rs, index) -> new Link(rs.getObject(1, UUID.class), rs.getString(2),
            rs.getString(3), rs.getString(4), rs.getString(5), rs.getInt(6))).stream()
            .collect(Collectors.toMap(Link::id, Function.identity()));
    }

    List<National> nationalCandidates() {
        var sql = """
            SELECT l.id, l.name, l.road_address, l.lot_address, l.lot_type, l.total_spaces,
               ST_X(l.location), ST_Y(l.location), %s
            FROM parkpredict.parking_lot l
            WHERE l.source_code = 'kr-standard-15012896' AND l.ownership = 'PUBLIC'
              AND (l.road_address LIKE '서울%%' OR l.lot_address LIKE '서울%%'
                OR l.location && ST_MakeEnvelope(126.75, 37.40, 127.20, 37.72, 4326))
            """.formatted(FINGERPRINT);
        return jdbc.query(sql, Map.of(), (rs, index) -> new National(rs.getObject(1, UUID.class), rs.getString(2),
            rs.getString(3), rs.getString(4), rs.getString(5), rs.getObject(6, Integer.class),
            rs.getObject(7, Double.class), rs.getObject(8, Double.class), rs.getString(9)));
    }

    @Transactional
    WriteCounts apply(List<Match> matches, Instant now) {
        int added = 0;
        int unchanged = 0;
        for (var match : matches) {
            var row = match.live();
            var params = Map.of("id", match.national().id(), "code", row.code(), "hash", match.national().fingerprint(),
                "name", row.name(), "address", row.address(), "type", row.type(), "total", row.total(),
                "method", match.method(), "at", Timestamp.from(now));
            var inserted = jdbc.update("""
                INSERT INTO parkpredict.parking_source_mapping
                    (parking_lot_id, guide_code, live_code, catalog_fingerprint, seoul_name, seoul_address,
                     seoul_type, seoul_total_spaces, verification_method, verified_at)
                SELECT l.id, :code, :code, :hash, :name, :address, :type, :total, :method, :at
                FROM parkpredict.parking_lot l WHERE l.id = :id AND %s = :hash
                ON CONFLICT DO NOTHING
                """.formatted(FINGERPRINT), params);
            if (inserted == 1) {
                added++;
                continue;
            }
            unchanged += jdbc.queryForObject("""
                SELECT count(*) FROM parkpredict.parking_source_mapping m
                JOIN parkpredict.parking_lot l ON l.id = m.parking_lot_id
                WHERE m.parking_lot_id = :id AND m.live_code = :code AND m.catalog_fingerprint = :hash
                  AND m.seoul_name = :name AND m.seoul_address = :address AND m.seoul_type = :type
                  AND m.seoul_total_spaces = :total AND m.catalog_fingerprint = %s
                """.formatted(FINGERPRINT), params, Integer.class);
        }
        return new WriteCounts(added, unchanged, matches.size() - unchanged - added);
    }

    record Link(UUID id, String code, String name, String address, String type, int total) {}
    record National(UUID id, String name, String roadAddress, String lotAddress, String lotType, Integer total,
                    Double longitude, Double latitude, String fingerprint) {}
    record Match(National national, SeoulRow live, String method) {}
    record WriteCounts(int inserted, int unchanged, int conflicts) {}
}
