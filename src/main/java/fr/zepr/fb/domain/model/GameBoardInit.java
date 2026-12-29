package fr.zepr.fb.domain.model;

import java.util.List;

public record GameBoardInit(
        int currentBubble,
        int nextBubble,
        List<String> pattern
) {
    public GameBoardInit {
        pattern = List.copyOf(pattern);
    }
}
