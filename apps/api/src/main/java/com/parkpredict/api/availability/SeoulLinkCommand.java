package com.parkpredict.api.availability;

import java.time.Instant;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import com.parkpredict.api.ParkPredictApiApplication;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import tools.jackson.databind.json.JsonMapper;

public final class SeoulLinkCommand {
    private SeoulLinkCommand() {}

    public static void main(String[] args) {
        if (args.length > 1 || (args.length == 1 && !"--apply".equals(args[0]))) {
            System.out.println("SEOUL_LINK_RESULT INVALID_ARGUMENT");
            System.exit(1);
        }
        boolean apply = args.length == 1;
        var app = new SpringApplication(ParkPredictApiApplication.class);
        app.setBannerMode(Banner.Mode.OFF);
        app.setWebApplicationType(WebApplicationType.NONE);
        try (var context = app.run("--spring.profiles.active=local", "--spring.flyway.enabled=false",
            "--logging.level.root=OFF", "--debug=false", "--trace=false")) {
            var source = context.getBean(SeoulParkingSource.class);
            var repository = context.getBean(SeoulMappingRepository.class);
            var guide = source.guide();
            var live = source.realtime();
            var assessment = SeoulFacilityMatcher.assess(guide, live.rows().values(), repository.nationalCandidates());
            var writes = apply ? repository.apply(assessment.accepted(), Instant.now()) : new SeoulMappingRepository.WriteCounts(0, 0, 0);
            var reasons = assessment.review().stream().collect(Collectors.groupingBy(SeoulFacilityMatcher.Review::reason,
                TreeMap::new, Collectors.counting()));
            var report = Map.of("mode", apply ? "APPLY" : "DRY_RUN", "guideRows", guide.size(), "liveRows", live.rows().size(),
                "commonCodes", assessment.commonCodes(), "verified", assessment.accepted().size(), "review", reasons,
                "candidates", assessment.accepted().stream().map(match ->
                    Map.of("id", match.national().id(), "code", match.live().code(), "method", match.method())).toList(),
                "write", writes);
            System.out.println("SEOUL_LINK_RESULT " + JsonMapper.builder().build().writeValueAsString(report));
        } catch (SeoulParkingSource.Failure failure) {
            System.out.println("SEOUL_LINK_RESULT " + failure.issue.name());
            System.exit(1);
        } catch (RuntimeException failure) {
            System.out.println("SEOUL_LINK_RESULT DATABASE_OR_CONFIGURATION");
            System.exit(1);
        }
    }
}
