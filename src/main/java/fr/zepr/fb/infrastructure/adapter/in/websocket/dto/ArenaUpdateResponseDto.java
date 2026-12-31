package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import io.micronaut.serde.annotation.Serdeable;

@Serdeable
public record ArenaUpdateResponseDto(
        String cmd,
        SlotDataDto payload
) {
    public static ArenaUpdateResponseDto of(SlotDataDto slot) {
        return new ArenaUpdateResponseDto("update", slot);
    }
}
