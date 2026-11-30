package com.parkpredict.api.analytics;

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

    ExplorationAnalyticsRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper json) throws IOException {
        this.jdbc = jdbc;
        this.json = json;
        dashboard = new ClassPathResource("analytics/dashboard.sql").getContentAsString(StandardCharsets.UTF_8);
        map = new ClassPathResource("analytics/map.sql").getContentAsString(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true, timeout = 5)
    public Dashboard dashboard(Filter filter) {
        var params = filters(filter).addValue("limit", filter.rowLimit());
        var value = jdbc.queryForObject(dashboard, params, String.class);
        return new Dashboard(Instant.now(), json.readValue(value, Report.class));
    }

    @Transactional(readOnly = true, timeout = 5)
    public Spatial spatial(Filter filter, Viewport bounds) {
        var params = filters(filter).addValue("west", bounds.west()).addValue("south", bounds.south())
            .addValue("east", bounds.east()).addValue("north", bounds.north())
            .addValue("detail", bounds.detail()).addValue("size", bounds.size());
        var rows = jdbc.query(map, params, (rs, ignored) -> {
            var region = rs.getString("region");
            return new Cell(rs.getString("key"), rs.getString("id"), rs.getString("name"),
                region == null ? null : Region.valueOf(region), rs.getDouble("longitude"), rs.getDouble("latitude"),
                rs.getLong("count"), rs.getLong("selections"), rs.getLong("comparisons"), rs.getLong("facilities"));
        });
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
