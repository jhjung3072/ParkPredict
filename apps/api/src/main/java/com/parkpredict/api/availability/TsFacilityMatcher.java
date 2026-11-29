package com.parkpredict.api.availability;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class TsFacilityMatcher {
    private TsFacilityMatcher() {}

    static Assessment assess(Map<String, TsParkingSource.Facility> facilities, Map<String, TsParkingSource.Live> reports,
                             List<SeoulMappingRepository.National> national) {
        var addresses = new HashMap<String,List<SeoulMappingRepository.National>>();
        for (var lot : national) {
            Stream.of(address(lot.roadAddress()), address(lot.lotAddress())).filter(value -> !value.isEmpty()).distinct()
                .forEach(value -> addresses.computeIfAbsent(value, ignored -> new ArrayList<>()).add(lot));
        }
        var matches = new ArrayList<Match>();
        var reasons = new TreeMap<String,Integer>();
        int common = 0;
        for (var item : reports.entrySet()) {
            var facility = facilities.get(item.getKey());
            var row = item.getValue();
            if (facility == null) { count(reasons, "FACILITY_ID_MISSING"); continue; }
            common++;
            if (!row.valid() || !Objects.equals(facility.total(), row.total())) { count(reasons, "SOURCE_SCOPE_MISMATCH"); continue; }
            if (!"공영".equals(facility.ownership())) { count(reasons, "PUBLIC_OWNERSHIP_UNCONFIRMED"); continue; }
            var location = address(facility.address());
            if (facility.region().isBlank() || facility.district().isBlank() || facility.name().isBlank()
                || !location.startsWith(address(facility.region())) || !location.contains(address(facility.district()))
                || !location.matches(".*[0-9].*")) { count(reasons, "ADDRESS_UNVERIFIED"); continue; }
            var candidates = addresses.getOrDefault(location, List.of()).stream()
                .filter(lot -> SeoulFacilityMatcher.name(lot.name()).equals(SeoulFacilityMatcher.name(facility.name()))).toList();
            if (candidates.size() != 1) { count(reasons, candidates.isEmpty() ? "NO_EXACT_MATCH" : "AMBIGUOUS_MATCH"); continue; }
            var lot = candidates.getFirst();
            if (!Objects.equals(lot.total(), row.total())) { count(reasons, "CATALOG_CAPACITY_MISMATCH"); continue; }
            matches.add(new Match(lot, item.getKey()));
        }
        return new Assessment(common, unique(matches, reasons), reasons);
    }

    static List<Match> unique(List<Match> matches, Map<String,Integer> reasons) {
        var byLot = matches.stream().collect(Collectors.groupingBy(match -> match.lot().id(), Collectors.counting()));
        var byCode = matches.stream().collect(Collectors.groupingBy(Match::code, Collectors.counting()));
        return matches.stream().filter(match -> {
            if (byLot.get(match.lot().id()) == 1 && byCode.get(match.code()) == 1) return true;
            count(reasons, "AMBIGUOUS_MAPPING");
            return false;
        }).toList();
    }

    private static void count(Map<String,Integer> reasons, String reason) { reasons.merge(reason, 1, Integer::sum); }

    private static String address(String value) {
        if (value == null) return "";
        return Normalizer.normalize(value.strip(), Normalizer.Form.NFKC)
            .replaceFirst("^서울(?=\\s)", "서울특별시").replaceAll("[\\p{Z}\\s]", "");
    }

    record Match(SeoulMappingRepository.National lot, String code) {}
    record Assessment(int common, List<Match> matches, Map<String,Integer> reasons) {}
}
