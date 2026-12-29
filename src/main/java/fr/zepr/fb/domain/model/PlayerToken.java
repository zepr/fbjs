package fr.zepr.fb.domain.model;

import java.util.Objects;
import java.util.UUID;

public record PlayerToken(String value) {

    public PlayerToken {
        Objects.requireNonNull(value, "PlayerToken value must not be null");
        if (value.isBlank()) {
            throw new IllegalArgumentException("PlayerToken value must not be blank");
        }
    }

    public static PlayerToken random() {
        return new PlayerToken(UUID.randomUUID().toString());
    }
}
