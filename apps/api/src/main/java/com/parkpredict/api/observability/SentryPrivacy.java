package com.parkpredict.api.observability;

import io.sentry.SentryBaseEvent;
import io.sentry.SentryOptions;
import io.sentry.SpanContext;
import io.sentry.protocol.SentrySpan;
import io.sentry.protocol.SentryTransaction;
import io.sentry.protocol.TransactionInfo;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.MDC;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Configuration(proxyBeanMethods = false)
class SentryPrivacy {
    @Bean
    static BeanPostProcessor orderSentryAfterRequestTracing() {
        return new BeanPostProcessor() {
            @Override public Object postProcessAfterInitialization(Object bean, String name) {
                if (bean instanceof FilterRegistrationBean<?> filter) {
                    if ("sentrySpringFilter".equals(name)) filter.setOrder(RequestTracing.FILTER_ORDER + 1);
                    if ("sentryTracingFilter".equals(name)) filter.setOrder(RequestTracing.FILTER_ORDER + 2);
                }
                return bean;
            }
        };
    }

    @Bean
    SentryOptions.BeforeSendCallback sanitizedErrors() {
        return (event, hint) -> {
            sanitize(event);
            event.setMessage(null);
            event.setThreads(null);
            event.setModules(null);
            event.setLogger(null);
            event.setFingerprints(null);
            event.setUnknown(null);
            event.setTransaction(safeName(event.getTransaction()));
            if (event.getExceptions() != null) event.getExceptions().forEach(exception -> {
                exception.setValue("ParkPredict error");
                exception.setUnknown(null);
                if (exception.getMechanism() != null) exception.getMechanism().setData(null);
                if (exception.getStacktrace() == null) return;
                exception.getStacktrace().setUnknown(null);
                if (exception.getStacktrace().getFrames() != null) exception.getStacktrace().getFrames().forEach(frame -> {
                    frame.setAbsPath(null);
                    frame.setContextLine(null);
                    frame.setPreContext(null);
                    frame.setPostContext(null);
                    frame.setVars(null);
                    frame.setUnknown(null);
                });
            });
            return event;
        };
    }

    @Bean
    SentryOptions.BeforeSendTransactionCallback sanitizedTransactions() {
        return (event, hint) -> {
            var name = safeName(event.getTransaction());
            if ("parkpredict".equals(name)) return null;
            var spans = event.getSpans().stream().map(span -> new SentrySpan(span.getStartTimestamp(), span.getTimestamp(),
                span.getTraceId(), span.getSpanId(), span.getParentSpanId(), span.getOp(),
                span.getOp().startsWith("db") ? "PostgreSQL" : null, span.getStatus(), span.getOrigin(), Map.of(), Map.of(), null)).toList();
            var safe = new SentryTransaction(name, event.getStartTimestamp(), event.getTimestamp(),
                spans, Map.of(), new TransactionInfo("route"));
            safe.setEventId(event.getEventId());
            safe.setRelease(event.getRelease());
            safe.setEnvironment(event.getEnvironment());
            safe.setSdk(event.getSdk());
            safe.setPlatform(event.getPlatform());
            safe.setTags(event.getTags());
            if (event.getContexts().getTrace() != null) safe.getContexts().setTrace(event.getContexts().getTrace());
            sanitize(safe);
            return safe;
        };
    }

    @Bean
    SentryOptions.BeforeBreadcrumbCallback noAutomaticBreadcrumbs() {
        return (breadcrumb, hint) -> null;
    }

    private static void sanitize(SentryBaseEvent event) {
        var trace = event.getContexts().getTrace();
        event.getContexts().clear();
        if (trace != null) {
            var safe = new SpanContext(trace.getTraceId(), trace.getSpanId(), trace.getOperation(),
                trace.getParentSpanId(), trace.getSamplingDecision());
            safe.setStatus(trace.getStatus());
            event.getContexts().setTrace(safe);
        }
        event.setUser(null);
        event.setRequest(null);
        event.setServerName(null);
        event.setExtras(null);
        event.setBreadcrumbs(null);
        event.setDebugMeta(null);
        var tags = new HashMap<String, String>();
        var id = MDC.get("requestId");
        if (id != null && id.matches("[a-f0-9-]{36}")) tags.put("request_id", id);
        var operation = event.getTag("operation");
        if (operation != null && operation.matches("DATABASE|EXTERNAL_API|KAFKA_PROCESSING|KAFKA_DLT")) tags.put("operation", operation);
        event.setTags(tags);
    }

    private static String safeName(String name) {
        if (name != null && name.matches("(GET|POST|HEAD) /api/v1/.*")) {
            var split = name.indexOf(' ');
            var route = MonitoringConfiguration.route(name.substring(split + 1));
            if (!route.equals("OTHER")) return name.substring(0, split) + " " + route;
        }
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes servlet) {
            var request = servlet.getRequest();
            var route = MonitoringConfiguration.route(request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE));
            var method = request.getMethod();
            if (!route.equals("OTHER") && method.matches("GET|POST|HEAD")) return method + " " + route;
        }
        return "parkpredict";
    }
}
