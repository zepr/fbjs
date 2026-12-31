package fr.zepr.fb.domain.model;

import java.util.List;
import java.util.Objects;

public record GameSetupBlueprint(
        SlotId slotId,
        String title,
        boolean chainReaction,
        PlayerToken ownerToken,
        List<HumanEntry> humans,
        String robotName
) {
    public GameSetupBlueprint {
        Objects.requireNonNull(slotId, "slotId must not be null");
        Objects.requireNonNull(title, "title must not be null");
        Objects.requireNonNull(ownerToken, "ownerToken must not be null");
        humans = List.copyOf(humans);
    }

    public record HumanEntry(PlayerToken token, String name) {
        public HumanEntry {
            Objects.requireNonNull(token, "token must not be null");
            Objects.requireNonNull(name, "name must not be null");
        }
    }
}
