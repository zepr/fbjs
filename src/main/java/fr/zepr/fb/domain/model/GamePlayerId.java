package fr.zepr.fb.domain.model;

import java.util.Objects;
import java.util.Optional;

public record GamePlayerId(String value) {

    public GamePlayerId {
        Objects.requireNonNull(value, "GamePlayerId value must not be null");
        if (!value.matches("p[1-9][0-9]*")) {
            throw new IllegalArgumentException("Invalid GamePlayerId format: " + value);
        }
    }

    public static GamePlayerId ofOneBasedIndex(int index) {
        if (index < 1) {
            throw new IllegalArgumentException("Player index must be >= 1, got: " + index);
        }
        return new GamePlayerId("p" + index);
    }

    public static Optional<GamePlayerId> parse(String raw) {
        if (raw == null || !raw.matches("p[1-9][0-9]*")) {
            return Optional.empty();
        }
        return Optional.of(new GamePlayerId(raw));
    }
}
