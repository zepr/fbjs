package fr.zepr.fb.domain.model;

public record SlotId(int value) {

    public SlotId {
        if (value < 0) {
            throw new IllegalArgumentException("SlotId must be >= 0, got: " + value);
        }
    }
}
