package com.parkpredict.api.observability;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

@Component
public class ExternalCallMetrics {
    public static final ExternalCallMetrics UNOBSERVED = new ExternalCallMetrics(null);

    public enum Operation {
        SEOUL_GUIDE("seoul"), SEOUL_REALTIME("seoul"), TS_FACILITIES("ts"), TS_REALTIME("ts"), KAKAO_SEARCH("kakao");

        private final String provider;
        Operation(String provider) { this.provider = provider; }
    }

    private final MeterRegistry meter;

    public ExternalCallMetrics(MeterRegistry meter) {
        this.meter = meter;
    }

    public <T> T attempt(Operation operation, Supplier<T> call) {
        if (meter == null) return call.get();
        var sample = Timer.start(meter);
        String outcome = "FAILURE";
        try {
            var result = call.get();
            outcome = "SUCCESS";
            return result;
        } finally {
            sample.stop(meter.timer("parkpredict.external.requests", "provider", operation.provider,
                "operation", operation.name(), "outcome", outcome));
        }
    }
}
