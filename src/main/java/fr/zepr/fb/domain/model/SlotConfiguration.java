package fr.zepr.fb.domain.model;

import java.util.Objects;

public record SlotConfiguration(
        String title,
        SlotColor color,
        boolean chainReaction,
        boolean withRobot
) {
    public SlotConfiguration {
        Objects.requireNonNull(title, "title must not be null");
        Objects.requireNonNull(color, "color must not be null");
    }
}
