package com.parkpredict.api.availability;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.Map;

import tools.jackson.databind.JsonNode;

record SeoulRow(String code, String name, String address, String type, Integer total, Integer occupied,
                String linked, Instant observedAt, Double longitude, Double latitude) {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss")
        .withResolverStyle(ResolverStyle.STRICT);

    static SeoulRow read(JsonNode node, boolean live) {
        return new SeoulRow(text(node, "PKLT_CD"), text(node, "PKLT_NM"), text(node, "ADDR"),
            text(node, live ? "PKLT_TYPE" : "PKLT_KND"), integer(node, "TPKCT"),
            live ? integer(node, "NOW_PRK_VHCL_CNT") : null, live ? text(node, "PRK_STTS_YN") : null,
            live ? time(text(node, "NOW_PRK_VHCL_UPDT_TM")) : null,
            live ? null : coordinate(node, "LOT"), live ? null : coordinate(node, "LAT"));
    }

    static String text(JsonNode node, String field) {
        var value = node.path(field);
        return value.isString() || value.isIntegralNumber() ? value.asString().strip() : "";
    }

    static Integer integer(JsonNode node, String field) {
        var value = text(node, field);
        if (!value.matches("-?[0-9]{1,9}")) return null;
        return Integer.valueOf(value);
    }

    private static Double coordinate(JsonNode node, String field) {
        var value = node.path(field);
        if (!value.isNumber() && !value.isString()) return null;
        try {
            var result = Double.parseDouble(value.asString());
            return Double.isFinite(result) ? result : null;
        } catch (NumberFormatException failure) {
            return null;
        }
    }

    private static Instant time(String value) {
        try {
            return LocalDateTime.parse(value, DATE).atZone(SEOUL).toInstant();
        } catch (DateTimeParseException failure) {
            return null;
        }
    }

    record Snapshot(Instant fetchedAt, Map<String, SeoulRow> rows, Instant cachedAt, Map<String, TsParkingSource.Live> reports) {
        Snapshot(Instant fetchedAt, Map<String, SeoulRow> rows) { this(fetchedAt, rows, null); }
        Snapshot(Instant fetchedAt, Map<String, SeoulRow> rows, Instant cachedAt) { this(fetchedAt, rows, cachedAt, Map.of()); }

        Snapshot {
            reports = reports == null ? Map.of() : Map.copyOf(reports);
            if (fetchedAt == null || rows == null || rows.isEmpty() && reports.isEmpty()) throw new IllegalArgumentException("Invalid snapshot");
            rows = Map.copyOf(rows);
        }
    }
}
