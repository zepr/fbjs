package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import fr.zepr.fb.domain.model.SlotSnapshot;
import io.micronaut.serde.annotation.Serdeable;

import java.util.List;

@Serdeable
public record SlotDataDto(
        int id,
        String state,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String title,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String color,
        @JsonInclude(JsonInclude.Include.ALWAYS)
        List<String> players
) {
    public static SlotDataDto fromDomain(SlotSnapshot snapshot) {
        return new SlotDataDto(
                snapshot.id(),
                snapshot.state().name(),
                snapshot.title(),
                snapshot.color() != null ? snapshot.color().name() : null,
                snapshot.players()
        );
    }
}
