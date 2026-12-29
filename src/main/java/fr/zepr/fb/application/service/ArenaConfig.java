package fr.zepr.fb.application.service;

import java.util.Objects;

public record ArenaConfig(
        String defaultUsername,
        String defaultSlotTitle,
        int minUsernameLength,
        int maxUsernameLength,
        int maxTitleLength
) {
    public ArenaConfig {
        Objects.requireNonNull(defaultUsername, "defaultUsername must not be null");
        Objects.requireNonNull(defaultSlotTitle, "defaultSlotTitle must not be null");
        if (minUsernameLength < 1 || maxUsernameLength < minUsernameLength) {
            throw new IllegalArgumentException("Invalid username length bounds");
        }
        if (maxTitleLength < 1) {
            throw new IllegalArgumentException("maxTitleLength must be >= 1");
        }
    }
}
