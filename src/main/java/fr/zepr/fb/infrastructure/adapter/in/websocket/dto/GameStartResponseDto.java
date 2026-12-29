package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record GameStartResponseDto(String cmd) {
    public static final GameStartResponseDto INSTANCE = new GameStartResponseDto("start");
}
