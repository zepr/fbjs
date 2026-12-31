package fr.zepr.fb.domain.model;

import java.util.List;

public record SlotSnapshot(
        int id,
        SlotState state,
        String title,
        SlotColor color,
        List<String> players
) {
    public SlotSnapshot {
        players = List.copyOf(players);
    }
}
