package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record ArenaAckDto(
        String cmd,
        boolean success,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String message
) {
}
