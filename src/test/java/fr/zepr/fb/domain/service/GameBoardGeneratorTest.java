package fr.zepr.fb.domain.service;

import fr.zepr.fb.domain.model.GameBoardInit;
import org.junit.jupiter.api.Test;

import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

class GameBoardGeneratorTest {

    @Test
    void generatesDeterministicBoardWithExpectedDimensionsAndColors() {
        GameBoardGenerator generator = new GameBoardGenerator(new Random(42L));

        GameBoardInit board = generator.generate();

        assertThat(board.currentBubble()).isBetween(1, 8);
        assertThat(board.nextBubble()).isBetween(1, 8);
        assertThat(board.seed()).isBetween(0L, 0xFFFF_FFFFL);
        assertThat(board.pattern()).hasSize(5);
        assertThat(board.pattern().get(0)).hasSize(8);
        assertThat(board.pattern().get(1)).hasSize(7);
        assertThat(board.pattern().get(2)).hasSize(8);
        assertThat(board.pattern().get(3)).hasSize(7);
        assertThat(board.pattern().get(4)).hasSize(8);
        assertThat(board.pattern()).allSatisfy(row -> assertThat(row).matches("[1-8]+"));

        GameBoardInit replay = new GameBoardGenerator(new Random(42L)).generate();
        assertThat(replay).isEqualTo(board);
    }
}
