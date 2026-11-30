package com.parkpredict.api.analytics;

import java.time.Instant;
import java.util.List;

public final class ExplorationAnalytics {
    private ExplorationAnalytics() {}

    public enum Region {
        SEOUL, BUSAN, DAEGU, INCHEON, GWANGJU, DAEJEON, ULSAN, SEJONG,
        GYEONGGI, GANGWON, CHUNGBUK, CHUNGNAM, JEONBUK, JEONNAM, GYEONGBUK, GYEONGNAM, JEJU
    }

    public record Dashboard(Instant queriedAt, Report report) {}
    public record Report(Summary summary, List<Count> types, List<Count> daily, List<Count> hours, List<Count> weekdays,
                         List<Pattern> patterns, List<Count> criteria, Weights weights,
                         List<Facility> facilities, List<RegionCount> regions) {}
    public record Summary(long total, long referencedEvents, long locatedEvents, long missingFacilityReferences,
                          long missingCoordinateReferences, long unknownRegionReferences, Instant latestProcessedAt) {}
    public record Count(String key, long count) {}
    public record Pattern(String metric, String key, long count) {}
    public record Weights(long count, Double distance, Double fee, Double availability) {}
    public record Facility(String id, String name, Region region, Double longitude, Double latitude, long count,
                           long selections, long comparisons) {}
    public record RegionCount(Region key, long count, long distinctEvents) {}
    public record Spatial(Instant queriedAt, String resolution, Double gridDegrees, boolean truncated, List<Cell> cells) {}
    public record Cell(String key, String id, String name, Region region, double longitude, double latitude,
                       long count, long selections, long comparisons, long facilities) {}
}
