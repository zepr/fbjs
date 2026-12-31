package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record GameTokenResponseDto(String cmd, String token) {

    public static GameTokenResponseDto victory(String gameToken) {
        return new GameTokenResponseDto("victory", gameToken);
    }

    public static GameTokenResponseDto disconnected(String gameToken) {
        return new GameTokenResponseDto("disconnected", gameToken);
    }
}
