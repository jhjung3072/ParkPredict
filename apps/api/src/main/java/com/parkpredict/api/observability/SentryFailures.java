package com.parkpredict.api.observability;

import io.sentry.Sentry;
import io.sentry.SpanStatus;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

public final class SentryFailures {
    public enum Kind {
        DATABASE, EXTERNAL_API, KAFKA_PROCESSING, KAFKA_DLT;

        private final AtomicLong nextSample = new AtomicLong();
    }

    private SentryFailures() {}

    public static void report(Kind kind, Throwable failure) {
        if (!Sentry.isEnabled()) return;
        if (kind != Kind.DATABASE) {
            long now = System.currentTimeMillis();
            long next = kind.nextSample.get();
            if (now < next || !kind.nextSample.compareAndSet(next, now + 60_000)) return;
        }
        Sentry.captureException(failure, scope -> scope.setTag("operation", kind.name()));
    }

    public static <T> T sql(Supplier<T> query) {
        var parent = Sentry.getSpan();
        if (parent == null) return query.get();
        var span = parent.startChild("db.query", "PostgreSQL");
        try {
            var result = query.get();
            span.setStatus(SpanStatus.OK);
            return result;
        } catch (RuntimeException failure) {
            span.setStatus(SpanStatus.INTERNAL_ERROR);
            throw failure;
        } finally {
            span.finish();
        }
    }
}
