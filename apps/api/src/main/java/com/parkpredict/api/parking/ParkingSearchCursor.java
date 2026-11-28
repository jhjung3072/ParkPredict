package com.parkpredict.api.parking;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

record ParkingSearchCursor(UUID revision, String scope, UUID id, String name, Integer spaces, Double distance) {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    static String scopeOf(ParkingSearchCriteria criteria) {
        try {
            var digest = MessageDigest.getInstance("SHA-256").digest(MAPPER.writeValueAsBytes(criteria));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("SHA-256 unavailable", failure);
        }
    }

    static ParkingSearchCursor read(String token, UUID revision, String scope, ParkingSearchCriteria.Sort sort) {
        if (token == null) return null;
        try {
            var cursor = MAPPER.readValue(Base64.getUrlDecoder().decode(token), ParkingSearchCursor.class);
            if (cursor == null || cursor.id == null || cursor.revision == null || !scope.equals(cursor.scope)
                || (sort == ParkingSearchCriteria.Sort.NAME && cursor.name == null)
                || (cursor.spaces != null && cursor.spaces < 0)
                || (sort == ParkingSearchCriteria.Sort.DISTANCE &&
                    (cursor.distance == null || !Double.isFinite(cursor.distance) || cursor.distance < 0))) {
                throw ParkingSearchProblem.invalid("cursor", "INVALID_CURSOR");
            }
            if (!revision.equals(cursor.revision)) throw ParkingSearchProblem.staleCursor();
            return cursor;
        } catch (JacksonException | IllegalArgumentException failure) {
            throw ParkingSearchProblem.invalid("cursor", "INVALID_CURSOR");
        }
    }

    static String encode(UUID revision, String scope, ParkingSearchResult.Item last, ParkingSearchCriteria.Sort sort) {
        var cursor = new ParkingSearchCursor(revision, scope, last.id(),
            sort == ParkingSearchCriteria.Sort.NAME ? last.name() : null,
            sort == ParkingSearchCriteria.Sort.SPACES ? last.totalSpaces() : null,
            sort == ParkingSearchCriteria.Sort.DISTANCE ? last.distanceM() : null);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(MAPPER.writeValueAsBytes(cursor));
    }
}
