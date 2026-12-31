package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record ArenaRequestDto(
        String cmd,
        String name,
        String pass,
        Boolean anon,
        String idx,
        String title,
        String color,
        Boolean chain,
        Boolean robot
) {
    public boolean isChainEnabled() {
        return Boolean.TRUE.equals(chain);
    }

    public boolean isRobotEnabled() {
        return Boolean.TRUE.equals(robot);
    }
}
