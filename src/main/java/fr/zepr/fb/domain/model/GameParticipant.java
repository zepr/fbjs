package fr.zepr.fb.domain.model;

import java.util.Objects;

public record GameParticipant(
        GamePlayerId gameToken,
        PlayerToken arenaToken,
        String name,
        boolean cpu
) {
    public GameParticipant {
        Objects.requireNonNull(gameToken, "gameToken must not be null");
        Objects.requireNonNull(name, "name must not be null");
        if (!cpu && arenaToken == null) {
            throw new IllegalArgumentException("Human participant must have an arenaToken");
        }
        if (cpu && arenaToken != null) {
            throw new IllegalArgumentException("CPU participant must not have an arenaToken");
        }
    }
}
