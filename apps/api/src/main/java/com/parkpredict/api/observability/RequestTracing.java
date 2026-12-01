package com.parkpredict.api.observability;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

@Component
@Order(RequestTracing.FILTER_ORDER)
public class RequestTracing extends OncePerRequestFilter {
    static final int FILTER_ORDER = Ordered.HIGHEST_PRECEDENCE + 10;
    private static final String ATTRIBUTE = RequestTracing.class.getName() + ".id";
    private static final Logger LOG = LoggerFactory.getLogger(RequestTracing.class);

    public static UUID id(HttpServletRequest request) {
        if (request.getAttribute(ATTRIBUTE) instanceof UUID saved) return saved;
        var id = UUID.randomUUID();
        request.setAttribute(ATTRIBUTE, id);
        return id;
    }

    public static UUID currentId() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes servlet
            ? id(servlet.getRequest()) : UUID.randomUUID();
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getServletPath().startsWith("/api/v1/");
    }

    @Override
    protected boolean shouldNotFilterAsyncDispatch() { return false; }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
        throws ServletException, IOException {
        var value = id(request).toString();
        response.setHeader("X-Request-ID", value);
        try (var ignored = MDC.putCloseable("requestId", value)) {
            var incoming = request.getHeader("baggage") == null ? request : new TraceBaggage(request);
            chain.doFilter(incoming, response);
            if (!request.isAsyncStarted() && response.getStatus() >= 500) {
                LOG.warn("API request failed requestId={} status={} route={}", value, response.getStatus(),
                    MonitoringConfiguration.route(request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE)));
            }
        }
    }
}
