package fr.zepr.fb.domain.model;

import java.util.Optional;

public enum SlotColor {
    pink,
    yellow,
    red,
    green,
    blue;

    public static Optional<SlotColor> fromWireValue(String raw) {
        if (raw == null || raw.isBlank()) {
            return Optional.empty();
        }
        return switch (raw.trim().toLowerCase(java.util.Locale.ROOT)) {
            case "pink" -> Optional.of(pink);
            case "yellow" -> Optional.of(yellow);
            case "red" -> Optional.of(red);
            case "green" -> Optional.of(green);
            case "blue" -> Optional.of(blue);
            default -> Optional.empty();
        };
    }
}
