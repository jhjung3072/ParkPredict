package com.parkpredict.api.parking;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
public class ParkingFeeCatalog {
    private static final TypeReference<Map<String, Object>> DOCUMENT = new TypeReference<>() {};
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    ParkingFeeCatalog(NamedParameterJdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public Map<UUID, Profile> find(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return jdbc.query("""
            SELECT id, fee_type, fee_terms, operating_hours, reference_date
            FROM parkpredict.parking_lot WHERE id IN (:ids)
            """, Map.of("ids", ids), (row, index) -> new Profile(row.getObject("id", UUID.class),
                row.getString("fee_type"), read(row.getString("fee_terms")), read(row.getString("operating_hours")),
                row.getObject("reference_date", LocalDate.class))).stream()
            .collect(Collectors.toMap(Profile::id, Function.identity()));
    }

    private Map<String, Object> read(String body) {
        return body == null ? Map.of() : json.readValue(body, DOCUMENT);
    }

    public record Profile(UUID id, String feeType, Map<String, Object> feeTerms, Map<String, Object> operatingHours,
                          LocalDate referenceDate) {}
}
