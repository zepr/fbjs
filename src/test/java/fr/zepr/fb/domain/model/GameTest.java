package fr.zepr.fb.domain.model;

import fr.zepr.fb.domain.model.GameSetupBlueprint.HumanEntry;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class GameTest {

    private static final GameBoardInit BOARD = new GameBoardInit(
            2, 5, List.of("12345678", "1234567", "12345678", "1234567", "12345678"), 42L
    );

    @Test
    void assignsPlayerCpuAndOpponentRolesCorrectlyAndTriggersStartOnce() {
        PlayerToken owner = PlayerToken.random();
        PlayerToken guest = PlayerToken.random();
        GameSetupBlueprint bp = new GameSetupBlueprint(
                new SlotId(0), "Arena", true, owner,
                List.of(new HumanEntry(owner, "Alice"), new HumanEntry(guest, "Bob")),
                "Bender"
        );
        Game game = Game.create(GameId.random(), bp, BOARD);

        Game.ConnectOutcome first = game.connectHuman(owner);
        assertThat(first).isInstanceOf(Game.ConnectOutcome.Connected.class);
        Game.ConnectOutcome.Connected ownerConn = (Game.ConnectOutcome.Connected) first;
        assertThat(ownerConn.startTriggered()).isFalse();
        assertThat(ownerConn.config().players()).containsExactly(
                new Game.PlayerView(new GamePlayerId("p1"), "Alice", PlayerRole.player),
                new Game.PlayerView(new GamePlayerId("p2"), "Bender", PlayerRole.cpu),
                new Game.PlayerView(new GamePlayerId("p3"), "Bob", PlayerRole.opponent)
        );
        assertThat(game.activeOpponentTokens(owner)).isEmpty();

        Game.ConnectOutcome second = game.connectHuman(guest);
        assertThat(second).isInstanceOf(Game.ConnectOutcome.Connected.class);
        Game.ConnectOutcome.Connected guestConn = (Game.ConnectOutcome.Connected) second;
        assertThat(guestConn.startTriggered()).isTrue();
        assertThat(guestConn.config().players()).containsExactly(
                new Game.PlayerView(new GamePlayerId("p1"), "Alice", PlayerRole.opponent),
                new Game.PlayerView(new GamePlayerId("p2"), "Bender", PlayerRole.opponent),
                new Game.PlayerView(new GamePlayerId("p3"), "Bob", PlayerRole.player)
        );
        assertThat(game.activeOpponentTokens(owner)).containsExactly(guest);
    }

    @Test
    void nonOwnerDisconnectReturnsGamePlayerIdAndAwardsVictoryWhenLastRemains() {
        PlayerToken owner = PlayerToken.random();
        PlayerToken guest = PlayerToken.random();
        GameSetupBlueprint bp = new GameSetupBlueprint(
                new SlotId(1), "Duel", false, owner,
                List.of(new HumanEntry(owner, "Alice"), new HumanEntry(guest, "Bob")),
                null
        );
        Game game = Game.create(GameId.random(), bp, BOARD);
        game.connectHuman(owner);
        game.connectHuman(guest);

        Game.DisconnectOutcome outcome = game.disconnectHuman(guest);
        assertThat(outcome).isInstanceOf(Game.DisconnectOutcome.ParticipantLeft.class);
        Game.DisconnectOutcome.ParticipantLeft left = (Game.DisconnectOutcome.ParticipantLeft) outcome;
        assertThat(left.disconnectedGameToken()).isEqualTo(new GamePlayerId("p2"));
        assertThat(left.winner()).contains(new GamePlayerId("p1"));
        assertThat(left.remainingConnectedHumans()).containsExactly(owner);
        assertThat(left.slotToRelease()).contains(new SlotId(1));
        assertThat(game.isFinished()).isTrue();

        assertThat(game.disconnectHuman(guest)).isInstanceOf(Game.DisconnectOutcome.NoAction.class);
    }

    @Test
    void ownerDisconnectClosesRemainingPlayersAndMarksGameFinished() {
        PlayerToken owner = PlayerToken.random();
        PlayerToken guest = PlayerToken.random();
        GameSetupBlueprint bp = new GameSetupBlueprint(
                new SlotId(2), "Match", true, owner,
                List.of(new HumanEntry(owner, "Alice"), new HumanEntry(guest, "Bob")),
                null
        );
        Game game = Game.create(GameId.random(), bp, BOARD);
        game.connectHuman(owner);
        game.connectHuman(guest);

        Game.DisconnectOutcome outcome = game.disconnectHuman(owner);
        assertThat(outcome).isInstanceOf(Game.DisconnectOutcome.OwnerLeft.class);
        Game.DisconnectOutcome.OwnerLeft left = (Game.DisconnectOutcome.OwnerLeft) outcome;
        assertThat(left.remainingConnectedHumans()).containsExactly(guest);
        assertThat(game.isFinished()).isTrue();
    }

    @Test
    void concurrentMarkLostEmitsExactlyOneVictory() throws Exception {
        PlayerToken p1 = PlayerToken.random();
        PlayerToken p2 = PlayerToken.random();
        GameSetupBlueprint bp = new GameSetupBlueprint(
                new SlotId(0), "Race", true, p1,
                List.of(new HumanEntry(p1, "Alice"), new HumanEntry(p2, "Bob")),
                null
        );
        Game game = Game.create(GameId.random(), bp, BOARD);
        game.connectHuman(p1);
        game.connectHuman(p2);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        AtomicInteger victories = new AtomicInteger();

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> f1 = executor.submit(() -> {
                ready.countDown();
                await(go);
                if (game.markLost(new GamePlayerId("p1")) instanceof Game.LostOutcome.Victory) {
                    victories.incrementAndGet();
                }
            });
            Future<?> f2 = executor.submit(() -> {
                ready.countDown();
                await(go);
                if (game.markLost(new GamePlayerId("p2")) instanceof Game.LostOutcome.Victory) {
                    victories.incrementAndGet();
                }
            });
            ready.await();
            go.countDown();
            f1.get();
            f2.get();
        }

        assertThat(victories.get()).isEqualTo(1);
        assertThat(game.isFinished()).isTrue();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
