package com.parkpredict.api.importer;

import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class ParkingRecordNormalizer {
    private static final Pattern TIME = Pattern.compile("(?:[01]\\d|2[0-3]):[0-5]\\d");
    private static final Set<String> DAYS = Set.of("평일", "토요일", "공휴일", "일요일");

    private final boolean confirmedWgs84;
    private final LocalDate today;

    ParkingRecordNormalizer(boolean confirmedWgs84, LocalDate today) {
        this.confirmedWgs84 = confirmedWgs84;
        this.today = today;
    }

    Row normalize(JsonNode row) {
        var id = text(row, "prkplceNo");
        var name = text(row, "prkplceNm");
        if (id == null || name == null) return new Row(id, null);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("name", name);
        put(result, "road_address", text(row, "rdnmadr"));
        put(result, "lot_address", text(row, "lnmadr"));
        put(result, "ownership", lookup(row, "prkplceSe", Map.of("공영", "PUBLIC", "민영", "PRIVATE")));
        put(result, "lot_type", lookup(row, "prkplceType", Map.of(
            "노상", "ON_STREET", "노외", "OFF_STREET", "부설", "ATTACHED")));
        put(result, "total_spaces", integer(row, "prkcmprt"));
        put(result, "accessible_parking", lookup(row, "pwdbsPpkZoneYn", Map.of("Y", true, "N", false)));
        put(result, "fee_type", lookup(row, "parkingchrgeInfo", Map.of("무료", "FREE", "유료", "PAID", "혼합", "MIXED")));
        put(result, "manager_name", text(row, "institutionNm"));
        put(result, "provider_code", text(row, "insttCode"));
        put(result, "provider_name", text(row, "insttNm"));
        put(result, "reference_date", date(row));
        addLocation(result, row);

        var hours = new LinkedHashMap<String, Object>();
        var days = text(row, "operDay");
        if (days != null) {
            var knownDays = Arrays.stream(days.split("\\+")).map(String::strip).filter(DAYS::contains).distinct().sorted().toList();
            if (!knownDays.isEmpty()) hours.put("days", knownDays);
        }
        put(hours, "weekdayOpen", time(row, "weekdayOperOpenHhmm"));
        put(hours, "weekdayClose", time(row, "weekdayOperColseHhmm"));
        put(hours, "saturdayOpen", time(row, "satOperOperOpenHhmm"));
        put(hours, "saturdayClose", time(row, "satOperCloseHhmm"));
        put(hours, "holidayOpen", time(row, "holidayOperOpenHhmm"));
        put(hours, "holidayClose", time(row, "holidayCloseOpenHhmm"));
        if (!hours.isEmpty()) result.put("operating_hours", hours);

        var fees = new LinkedHashMap<String, Object>();
        put(fees, "basicMinutes", integer(row, "basicTime"));
        put(fees, "basicWon", integer(row, "basicCharge"));
        put(fees, "extraMinutes", integer(row, "addUnitTime"));
        put(fees, "extraWon", integer(row, "addUnitCharge"));
        put(fees, "dayPermitMinutes", integer(row, "dayCmmtktAdjTime"));
        put(fees, "dayPermitWon", integer(row, "dayCmmtkt"));
        put(fees, "monthlyPermitWon", integer(row, "monthCmmtkt"));
        put(fees, "paymentMethods", text(row, "metpay"));
        if (!fees.isEmpty()) result.put("fee_terms", fees);
        return new Row(id, result);
    }

    private void addLocation(Map<String, Object> result, JsonNode row) {
        var latitudeField = row.path("latitude");
        var longitudeField = row.path("longitude");
        var lat = sourceCoordinate(latitudeField);
        var lon = sourceCoordinate(longitudeField);
        put(result, "source_latitude", lat);
        put(result, "source_longitude", lon);
        var latitude = decimal(lat);
        var longitude = decimal(lon);
        String status;
        if ((!missingCoordinate(latitudeField) && !inside(latitude, 32, 40))
            || (!missingCoordinate(longitudeField) && !inside(longitude, 123, 133))) {
            status = "INVALID";
        } else if (latitude == null || longitude == null) {
            status = "MISSING";
        } else if (!confirmedWgs84) {
            status = "UNVERIFIED_CRS";
        } else {
            status = "VALID";
            result.put("latitude", latitude);
            result.put("longitude", longitude);
        }
        result.put("location_status", status);
    }

    private String date(JsonNode row) {
        var value = text(row, "referenceDate");
        if (value == null) return null;
        try {
            var date = LocalDate.parse(value);
            return date.isAfter(today) ? null : date.toString();
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static String time(JsonNode row, String key) {
        var value = text(row, key);
        return value != null && TIME.matcher(value).matches() ? value : null;
    }

    private static boolean inside(Double value, double min, double max) {
        return value != null && value >= min && value <= max;
    }

    private static Double decimal(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return new BigDecimal(value.strip()).doubleValue();
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static Integer integer(JsonNode row, String key) {
        var value = scalar(row, key);
        if (value == null) return null;
        try {
            int number = Integer.parseInt(value);
            return number < 0 ? null : number;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static <T> T lookup(JsonNode row, String key, Map<String, T> allowed) {
        var value = text(row, key);
        return value == null ? null : allowed.get(value);
    }

    private static boolean missingCoordinate(JsonNode field) {
        return field.isMissingNode() || field.isNull() || (field.isString() && field.asString().isBlank());
    }

    private static String sourceCoordinate(JsonNode field) {
        if (!field.isString() && !field.isNumber()) return null;
        var value = field.asString();
        return value.indexOf(0) < 0 ? value : null;
    }

    private static String scalar(JsonNode row, String key) {
        var value = row.path(key);
        return value.isNumber() ? value.asString() : text(row, key);
    }

    private static String text(JsonNode row, String key) {
        var node = row.path(key);
        if (!node.isString()) return null;
        var value = node.asString().strip();
        return value.isEmpty() || value.indexOf(0) >= 0 ? null : value;
    }

    private static void put(Map<String, Object> target, String key, Object value) {
        if (value != null) target.put(key, value);
    }

    record Row(String externalId, Map<String, Object> payload) {}
}
