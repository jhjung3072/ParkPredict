package com.parkpredict.api.analytics;

import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.core.converter.ModelConverters;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class InteractionEventOpenApi {
    @Bean
    OpenApiCustomizer interactionEventSchemas() {
        return api -> {
            var converters = ModelConverters.getInstance(true);
            for (var type : InteractionEvent.EventType.values()) {
                var resolved = converters.resolveAsResolvedSchema(new AnnotatedType(type.payloadType).resolveAsRef(true));
                resolved.referencedSchemas.forEach(api.getComponents()::addSchemas);
            }
        };
    }
}
