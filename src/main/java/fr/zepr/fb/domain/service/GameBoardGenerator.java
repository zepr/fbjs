package fr.zepr.fb.domain.service;

import fr.zepr.fb.domain.model.GameBoardInit;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.random.RandomGenerator;

public final class GameBoardGenerator {

    private static final int BUBBLE_COLORS = 8;
    private static final int PATTERN_ROWS = 5;
    private static final int EVEN_ROW_LENGTH = 8;

    private final RandomGenerator randomGenerator;

    public GameBoardGenerator(RandomGenerator randomGenerator) {
        this.randomGenerator = Objects.requireNonNull(randomGenerator, "randomGenerator must not be null");
    }

    public GameBoardInit generate() {
        int currentBubble = nextColor();
        int nextBubble = nextColor();

        List<String> pattern = new ArrayList<>(PATTERN_ROWS);
        StringBuilder row = new StringBuilder(EVEN_ROW_LENGTH);

        for (int i = 0; i < PATTERN_ROWS; i++) {
            int rowLength = EVEN_ROW_LENGTH - (i & 1);
            for (int j = 0; j < rowLength; j++) {
                row.append(nextColor());
            }
            pattern.add(row.toString());
            row.setLength(0);
        }

        long seed = randomGenerator.nextLong() & 0xFFFF_FFFFL;
        return new GameBoardInit(currentBubble, nextBubble, pattern, seed);
    }

    private int nextColor() {
        return randomGenerator.nextInt(BUBBLE_COLORS) + 1;
    }
}
