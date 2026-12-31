package fr.zepr.fb.domain.model;

import java.util.Objects;
import java.util.UUID;

public record GameId(String value) {

    public GameId {
        Objects.requireNonNull(value, "GameId value must not be null");
        if (value.isBlank()) {
            throw new IllegalArgumentException("GameId value must not be blank");
        }
    }

    public static GameId random() {
        return new GameId(UUID.randomUUID().toString());
    }
}
