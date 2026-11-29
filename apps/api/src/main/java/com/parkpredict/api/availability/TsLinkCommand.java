package com.parkpredict.api.availability;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;

import com.parkpredict.api.ParkPredictApiApplication;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import tools.jackson.databind.json.JsonMapper;

public final class TsLinkCommand {
    private TsLinkCommand() {}

    public static void main(String[] args) {
        if (args.length > 1 || (args.length == 1 && !"--apply".equals(args[0]))) {
            System.out.println("TS_LINK_RESULT INVALID_ARGUMENT");
            System.exit(1);
        }
        boolean apply = args.length == 1;
        var districts = Arrays.stream(System.getenv().getOrDefault("TS_PARKING_DISTRICTS", "11110").split(",", -1))
            .map(String::strip).distinct().toList();
        if (districts.size() > 8 || districts.stream().anyMatch(code -> !code.matches("[0-9]{5}"))) {
            System.out.println("TS_LINK_RESULT INVALID_DISTRICT");
            System.exit(1);
        }
        var app = new SpringApplication(ParkPredictApiApplication.class);
        app.setBannerMode(Banner.Mode.OFF);
        app.setWebApplicationType(WebApplicationType.NONE);
        try (var context = app.run("--spring.profiles.active=local", "--spring.flyway.enabled=false",
            "--logging.level.root=OFF", "--debug=false", "--trace=false")) {
            var source = context.getBean(TsParkingSource.class);
            var repository = context.getBean(TsMappingRepository.class);
            var national = repository.national();
            var candidates = new ArrayList<TsFacilityMatcher.Match>();
            var regions = new TreeMap<String,Object>();
            var reasons = new TreeMap<String,Integer>();
            for (var district : districts) {
                try {
                    var live = source.regionalReports(district);
                    var facilities = live.isEmpty() ? Map.<String,TsParkingSource.Facility>of() : source.facilities(district);
                    var result = TsFacilityMatcher.assess(facilities, live, national);
                    candidates.addAll(result.matches());
                    result.reasons().forEach((reason, count) -> reasons.merge(reason, count, Integer::sum));
                    regions.put(district, Map.of("facilities", facilities.size(), "reports", live.size(), "common", result.common()));
                } catch (SeoulParkingSource.Failure failure) {
                    if (failure.issue == AvailabilityResponse.Issue.SOURCE_AUTH || failure.issue == AvailabilityResponse.Issue.SOURCE_LIMIT
                        || failure.issue == AvailabilityResponse.Issue.SOURCE_UNCONFIGURED) throw failure;
                    regions.put(district, Map.of("issue", failure.issue));
                }
            }
            var accepted = TsFacilityMatcher.unique(candidates, reasons);
            var approved = System.getenv("TS_PARKING_APPROVED_IDS");
            if (apply && approved != null && !approved.isBlank()) {
                var ids = Arrays.stream(approved.split(",", -1)).map(String::strip).map(UUID::fromString).collect(Collectors.toSet());
                accepted = accepted.stream().filter(item -> ids.contains(item.lot().id())).toList();
                if (accepted.size() != ids.size()) {
                    System.out.println("TS_LINK_RESULT APPROVED_CANDIDATES_CHANGED");
                    System.exit(1);
                }
            }
            var writes = repository.save(accepted, apply);
            var report = Map.of("mode", apply ? "APPLY" : "DRY_RUN", "regions", regions, "verified", accepted.size(),
                "reviews", reasons, "ambiguous", reasons.getOrDefault("AMBIGUOUS_MATCH", 0) + reasons.getOrDefault("AMBIGUOUS_MAPPING", 0),
                "candidates", accepted.stream().map(item -> Map.of("name", item.lot().name(), "id", item.lot().id(), "code", item.code())).toList(),
                "writes", writes);
            System.out.println("TS_LINK_RESULT " + JsonMapper.builder().build().writeValueAsString(report));
        } catch (SeoulParkingSource.Failure failure) {
            System.out.println("TS_LINK_RESULT " + failure.issue.name());
            System.exit(1);
        } catch (RuntimeException failure) {
            System.out.println("TS_LINK_RESULT DATABASE_OR_CONFIGURATION");
            System.exit(1);
        }
    }
}
