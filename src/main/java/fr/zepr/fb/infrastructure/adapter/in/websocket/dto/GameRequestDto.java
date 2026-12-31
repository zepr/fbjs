package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record GameRequestDto(
        String type,
        String cmd,
        String token
) {
}
