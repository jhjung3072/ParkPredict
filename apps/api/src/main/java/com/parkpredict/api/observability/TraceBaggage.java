package com.parkpredict.api.observability;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import java.util.Collections;
import java.util.Enumeration;
import java.util.regex.Pattern;

final class TraceBaggage extends HttpServletRequestWrapper {
    private static final Pattern SAFE = Pattern.compile(
        "sentry-(?:trace_id=[a-f0-9]{32}|public_key=[a-f0-9]{32}|sampled=(?:true|false)|sample_(?:rate|rand)=(?:0(?:\\.\\d{1,17})?|1(?:\\.0{1,17})?))");
    private final String baggage;

    TraceBaggage(HttpServletRequest request) {
        super(request);
        baggage = Collections.list(request.getHeaders("baggage")).stream()
            .flatMap(value -> Pattern.compile(",").splitAsStream(value)).map(String::strip)
            .filter(value -> SAFE.matcher(value).matches()).distinct().limit(5)
            .collect(java.util.stream.Collectors.joining(","));
    }

    @Override public String getHeader(String name) {
        if (!"baggage".equalsIgnoreCase(name)) return super.getHeader(name);
        return baggage.isEmpty() ? null : baggage;
    }

    @Override public Enumeration<String> getHeaders(String name) {
        if (!"baggage".equalsIgnoreCase(name)) return super.getHeaders(name);
        return baggage.isEmpty() ? Collections.emptyEnumeration() : Collections.enumeration(java.util.List.of(baggage));
    }
}
