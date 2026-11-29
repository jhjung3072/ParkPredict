package com.parkpredict.api.availability;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class SeoulFacilityMatcher {
    private SeoulFacilityMatcher() {}

    static Assessment assess(Map<String, SeoulRow> guide, Collection<SeoulRow> live,
                             List<SeoulMappingRepository.National> national) {
        Map<Key, List<SeoulMappingRepository.National>> eligible = new HashMap<>();
        for (var lot : national) {
            if (lot.total() == null || lot.total() <= 0 || lot.lotType() == null) continue;
            var type = switch (lot.lotType()) { case "ON_STREET" -> "NS"; case "OFF_STREET" -> "NW"; default -> ""; };
            Stream.of(address(lot.roadAddress()), address(lot.lotAddress())).filter(value -> !value.isBlank()).distinct()
                .forEach(value -> eligible.computeIfAbsent(new Key(name(lot.name()), value, type), key -> new ArrayList<>()).add(lot));
        }
        var matches = new ArrayList<SeoulMappingRepository.Match>();
        var review = new ArrayList<Review>();
        int commonCodes = 0;
        for (var row : live) {
            var reference = guide.get(row.code());
            if (reference == null) {
                review.add(new Review(row.code(), "GUIDE_CODE_MISSING"));
                continue;
            }
            commonCodes++;
            if (!sameScope(row, reference.name(), reference.address(), reference.type(), reference.total())) {
                review.add(new Review(row.code(), "SEOUL_SCOPE_MISMATCH"));
                continue;
            }
            var sameAddress = eligible.getOrDefault(new Key(name(row.name()), address(row.address()), row.type()), List.of());
            if (sameAddress.size() != 1) {
                review.add(new Review(row.code(), sameAddress.isEmpty() ? "NO_EXACT_NATIONAL_MATCH" : "MULTIPLE_NATIONAL_MATCHES"));
                continue;
            }
            var lot = sameAddress.getFirst();
            if (!Objects.equals(lot.total(), row.total())) {
                review.add(new Review(row.code(), "NATIONAL_CAPACITY_MISMATCH"));
                continue;
            }
            boolean noSourcePoint = reference.longitude() == null && reference.latitude() == null
                || Double.valueOf(0).equals(reference.longitude()) && Double.valueOf(0).equals(reference.latitude());
            if ((!noSourcePoint && !seoulPoint(reference.longitude(), reference.latitude()))
                || (lot.longitude() != null || lot.latitude() != null) && !seoulPoint(lot.longitude(), lot.latitude())) {
                review.add(new Review(row.code(), "INVALID_COORDINATE"));
                continue;
            }
            boolean comparePoints = !noSourcePoint && lot.longitude() != null && lot.latitude() != null;
            if (comparePoints && distance(reference.longitude(), reference.latitude(), lot.longitude(), lot.latitude()) > 150) {
                review.add(new Review(row.code(), "COORDINATE_MISMATCH"));
                continue;
            }
            matches.add(new SeoulMappingRepository.Match(lot, row, comparePoints ? "EXACT_ADDRESS_AND_COORDINATES" : "EXACT_ADDRESS"));
        }
        Map<UUID, Long> linksPerLot = matches.stream().collect(Collectors.groupingBy(match -> match.national().id(), Collectors.counting()));
        var verified = matches.stream().filter(match -> {
            if (linksPerLot.get(match.national().id()) == 1L) return true;
            review.add(new Review(match.live().code(), "MULTIPLE_LIVE_CODES"));
            return false;
        }).toList();
        return new Assessment(commonCodes, verified, List.copyOf(review));
    }

    static boolean sameScope(SeoulRow row, String expectedName, String expectedAddress, String expectedType, Integer expectedTotal) {
        var rowName = name(row.name());
        var rowAddress = address(row.address());
        return !rowName.isEmpty() && rowAddress.matches("[가-힣]{1,8}구.+[0-9].*")
            && rowName.equals(name(expectedName)) && rowAddress.equals(address(expectedAddress))
            && ("NS".equals(row.type()) || "NW".equals(row.type())) && row.type().equals(expectedType)
            && row.total() != null && row.total() > 0 && row.total().equals(expectedTotal);
    }

    static String name(String value) {
        return normalized(value).replaceFirst("\\s*\\(시\\)\\s*$", "").replaceAll("[\\p{P}\\p{Z}\\s]", "");
    }

    static String address(String value) {
        return normalized(value).replaceFirst("^서울(?:특별시|시)?\\s+", "").replaceAll("[\\p{Z}\\s]", "");
    }

    private static String normalized(String value) {
        return value == null ? "" : Normalizer.normalize(value.strip(), Normalizer.Form.NFKC);
    }

    private static boolean seoulPoint(Double lon, Double lat) {
        return lon != null && lat != null && lon >= 126.75 && lon <= 127.20 && lat >= 37.40 && lat <= 37.72;
    }

    private static double distance(double oneLon, double oneLat, double twoLon, double twoLat) {
        double north = Math.toRadians(twoLat - oneLat);
        double east = Math.toRadians(twoLon - oneLon) * Math.cos(Math.toRadians((oneLat + twoLat) / 2));
        return 6_371_008.8 * Math.hypot(north, east);
    }

    private record Key(String name, String address, String type) {}
    record Review(String code, String reason) {}
    record Assessment(int commonCodes, List<SeoulMappingRepository.Match> accepted, List<Review> review) {}
}
