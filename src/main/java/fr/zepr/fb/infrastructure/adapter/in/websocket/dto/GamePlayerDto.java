package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record GamePlayerDto(
        String token,
        String name,
        String type
) {
}
