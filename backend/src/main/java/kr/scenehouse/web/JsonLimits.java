package kr.scenehouse.web;

import com.fasterxml.jackson.core.StreamReadConstraints;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class JsonLimits {
    @Bean
    Jackson2ObjectMapperBuilderCustomizer limitJsonInput() {
        return builder -> builder.postConfigurer(mapper -> mapper.getFactory().setStreamReadConstraints(
                StreamReadConstraints.builder().maxDocumentLength(16_384).maxStringLength(4_000)
                        .maxNestingDepth(20).maxNumberLength(24).build()));
    }
}
