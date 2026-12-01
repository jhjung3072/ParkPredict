package com.parkpredict.api.analytics;

import com.parkpredict.api.observability.SentryFailures;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import static com.parkpredict.api.analytics.ExplorationAnalytics.*;
import static com.parkpredict.api.analytics.ExplorationQuery.*;

@Repository
class ExplorationAnalyticsRepository {
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    private final String dashboard;
    private final String map;
    private final Timer dashboardQuery;
    private final Timer dashboardDecode;
    private final Timer spatialQuery;

    ExplorationAnalyticsRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper json, MeterRegistry meters) throws IOException {
        this.jdbc = jdbc;
        this.json = json;
        dashboard = new ClassPathResource("analytics/dashboard.sql").getContentAsString(StandardCharsets.UTF_8);
        map = new ClassPathResource("analytics/map.sql").getContentAsString(StandardCharsets.UTF_8);
        dashboardQuery = meters.timer("parkpredict.analytics.query", "view", "dashboard", "phase", "sql");
        dashboardDecode = meters.timer("parkpredict.analytics.query", "view", "dashboard", "phase", "decode");
        spatialQuery = meters.timer("parkpredict.analytics.query", "view", "map", "phase", "sql_and_mapping");
    }

    @Transactional(readOnly = true, timeout = 5)
    public Dashboard dashboard(Filter filter) {
        var params = filters(filter).addValue("limit", filter.rowLimit());
        var sql = dashboardSql(filter);
        var value = dashboardQuery.record(() -> SentryFailures.sql(() -> jdbc.queryForObject(sql, params, String.class)));
        var report = dashboardDecode.record(() -> json.readValue(value, Report.class));
        return new Dashboard(Instant.now(), report);
    }

    private String dashboardSql(Filter filter) {
        return dashboard.replace("/* event type filter */", filter.type() == null ? "" : "AND e.event_type = :type")
            .replace("/* event region filter */", filter.region() == null ? "" : """
                AND EXISTS (
                    SELECT 1 FROM interaction_event_facility f JOIN interaction_catalog p ON p.id = f.parking_lot_id
                    WHERE f.event_id = e.event_id AND p.region = :region
                )
                """)
            .replace("/* facility region filter */", filter.region() == null ? "" : "AND p.region = :region");
    }

    @Transactional(readOnly = true, timeout = 5)
    public Spatial spatial(Filter filter, Viewport bounds) {
        var params = filters(filter).addValue("west", bounds.west()).addValue("south", bounds.south())
            .addValue("east", bounds.east()).addValue("north", bounds.north())
            .addValue("detail", bounds.detail()).addValue("size", bounds.size());
        var rows = spatialQuery.record(() -> jdbc.query(map, params, (rs, ignored) -> {
            var region = rs.getString("region");
            return new Cell(rs.getString("key"), rs.getString("id"), rs.getString("name"),
                region == null ? null : Region.valueOf(region), rs.getDouble("longitude"), rs.getDouble("latitude"),
                rs.getLong("count"), rs.getLong("selections"), rs.getLong("comparisons"), rs.getLong("facilities"));
        }));
        return new Spatial(Instant.now(), bounds.detail() ? "FACILITY" : "GRID", bounds.detail() ? null : bounds.size(),
            rows.size() > 400, rows.stream().limit(400).toList());
    }

    static MapSqlParameterSource filters(Filter filter) {
        return new MapSqlParameterSource()
            .addValue("origin", filter.origin().name())
            .addValue("type", filter.type() == null ? null : filter.type().name())
            .addValue("region", filter.region() == null ? null : filter.region().name())
            .addValue("from", filter.from()).addValue("to", filter.to())
            .addValue("start", filter.from().atStartOfDay(Filter.KST).toOffsetDateTime())
            .addValue("until", filter.to().plusDays(1).atStartOfDay(Filter.KST).toOffsetDateTime());
    }
}
