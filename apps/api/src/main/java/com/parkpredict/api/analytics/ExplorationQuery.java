package com.parkpredict.api.analytics;

import com.parkpredict.api.analytics.ExplorationAnalytics.Region;
import com.parkpredict.api.analytics.InteractionEvent.DataOrigin;
import com.parkpredict.api.analytics.InteractionEvent.EventType;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import org.springframework.format.annotation.DateTimeFormat;

final class ExplorationQuery {
    private ExplorationQuery() {}

    record Filter(@NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                  @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                  @NotNull DataOrigin origin, Region region, EventType type, @Min(1) @Max(20) Integer limit) {
        static final ZoneId KST = ZoneId.of("Asia/Seoul");

        void verify() {
            if (from.getYear() < 2000 || to.getYear() > 2100 || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) >= 90) {
                throw new InvalidQuery();
            }
        }

        int rowLimit() { return limit == null ? 12 : limit; }
    }

    record Viewport(@NotNull Double west, @NotNull Double south, @NotNull Double east, @NotNull Double north,
                    @NotNull @Min(0) @Max(22) Integer zoom) {
        void verify() {
            if (!Double.isFinite(west) || !Double.isFinite(south) || !Double.isFinite(east) || !Double.isFinite(north)
                || west < -180 || east > 180 || south < -85 || north > 85 || west >= east || south >= north) {
                throw new InvalidQuery();
            }
        }

        boolean detail() { return zoom >= 13; }

        double size() {
            if (zoom <= 5) return 1;
            if (zoom <= 7) return 0.35;
            if (zoom <= 9) return 0.12;
            if (zoom <= 11) return 0.035;
            return 0.0125;
        }
    }

    static final class InvalidQuery extends RuntimeException {}
}
