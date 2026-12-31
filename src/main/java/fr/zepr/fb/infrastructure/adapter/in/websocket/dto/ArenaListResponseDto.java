package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.micronaut.serde.annotation.Serdeable;

import java.util.List;

@Serdeable
public record ArenaListResponseDto(
        String cmd,
        @JsonInclude(JsonInclude.Include.ALWAYS)
        List<SlotDataDto> payload
) {
    public static ArenaListResponseDto of(List<SlotDataDto> slots) {
        return new ArenaListResponseDto("list", slots);
    }
}
