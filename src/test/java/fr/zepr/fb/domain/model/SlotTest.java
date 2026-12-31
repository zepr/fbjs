package fr.zepr.fb.domain.model;

import fr.zepr.fb.domain.service.RobotCatalog;
import fr.zepr.fb.domain.service.RobotSelector;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SlotTest {

    private final RobotSelector deterministicRobot = new RobotSelector(new Random(0L));

    @Test
    void fullLifecycleFromEmptyToRunAndOwnerDismiss() {
        Slot slot = new Slot(new SlotId(0));
        PlayerToken owner = PlayerToken.random();
        PlayerToken p2 = PlayerToken.random();

        SlotSnapshot configSnap = slot.takeOwnership(owner, "Alice");
        assertThat(configSnap.state()).isEqualTo(SlotState.config);
        assertThat(configSnap.color()).isNull();
        assertThat(configSnap.players()).containsExactly("Alice");

        SlotSnapshot joinSnap = slot.configure(
                owner,
                new SlotConfiguration("Partie test", SlotColor.green, true, true),
                deterministicRobot
        );
        assertThat(joinSnap.state()).isEqualTo(SlotState.join);
        assertThat(joinSnap.title()).isEqualTo("Partie test");
        assertThat(joinSnap.color()).isEqualTo(SlotColor.green);
        assertThat(joinSnap.players()).hasSize(2);
        assertThat(joinSnap.players().get(0)).isEqualTo("Alice");
        assertThat(RobotCatalog.FAMOUS_ROBOTS).contains(joinSnap.players().get(1));

        SlotSnapshot afterJoin = slot.join(p2, "Bob");
        assertThat(afterJoin.players()).hasSize(3);
        assertThat(afterJoin.players().get(0)).isEqualTo("Alice");
        assertThat(afterJoin.players().get(2)).isEqualTo("Bob");

        Slot.StartResult started = slot.start(owner);
        assertThat(started.snapshot().state()).isEqualTo(SlotState.run);
        assertThat(started.blueprint().robotName()).isNotNull();

        assertThatThrownBy(() -> slot.dismiss(owner, false))
                .isInstanceOf(DomainException.class)
                .hasMessage("Can't leave running game");

        Slot.DismissResult dismissed = slot.dismiss(owner, true);
        assertThat(dismissed.snapshot().state()).isEqualTo(SlotState.empty);
        assertThat(dismissed.snapshot().title()).isNull();
        assertThat(dismissed.snapshot().color()).isNull();
        assertThat(dismissed.snapshot().players()).isEmpty();
        assertThat(dismissed.evictedPlayers()).containsExactlyInAnyOrder(owner, p2);
    }

    @Test
    void revertsFullToJoinWhenNonOwnerLeavesAndClearsRobotWhenDisabled() {
        Slot slot = new Slot(new SlotId(1), 3);
        PlayerToken owner = PlayerToken.random();
        PlayerToken p2 = PlayerToken.random();

        slot.takeOwnership(owner, "Alice");
        slot.configure(owner, new SlotConfiguration("Duel", SlotColor.blue, false, true), deterministicRobot);
        SlotSnapshot fullSnap = slot.join(p2, "Bob");
        assertThat(fullSnap.state()).isEqualTo(SlotState.full);

        Slot.DismissResult left = slot.dismiss(p2, false);
        assertThat(left.snapshot().state()).isEqualTo(SlotState.join);
        assertThat(left.evictedPlayers()).containsExactly(p2);

        SlotSnapshot noRobot = slot.configure(
                owner,
                new SlotConfiguration("Duel", SlotColor.red, true, false),
                deterministicRobot
        );
        assertThat(noRobot.players()).containsExactly("Alice");
        assertThat(noRobot.color()).isEqualTo(SlotColor.red);
        assertThat(noRobot.state()).isEqualTo(SlotState.join);

        assertThatThrownBy(() -> slot.start(owner))
                .isInstanceOf(DomainException.class)
                .hasMessage("Not enough players");
    }

    @Test
    void updatesPlayerNameInPlaceAndResetsOnlyForExpectedOwner() {
        Slot slot = new Slot(new SlotId(2));
        PlayerToken owner = PlayerToken.random();
        PlayerToken other = PlayerToken.random();

        slot.takeOwnership(owner, "OldName");
        SlotSnapshot renamed = slot.updatePlayerName(owner, "NewName").orElseThrow();
        assertThat(renamed.players()).containsExactly("NewName");

        assertThat(slot.forceResetIfOwnedBy(other)).isEmpty();
        assertThat(slot.isOccupied()).isTrue();

        assertThat(slot.forceResetIfOwnedBy(owner)).isPresent();
        assertThat(slot.isOccupied()).isFalse();
    }

    @Test
    void onlyOneVirtualThreadCanTakeOwnershipUnderHeavyContention() throws Exception {
        Slot slot = new Slot(new SlotId(3));
        int threads = 64;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger winners = new AtomicInteger();
        AtomicInteger failures = new AtomicInteger();

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<?>> futures = new ArrayList<>(threads);
            for (int i = 0; i < threads; i++) {
                final int idx = i;
                futures.add(executor.submit(() -> {
                    ready.countDown();
                    try {
                        start.await();
                        slot.takeOwnership(PlayerToken.random(), "P" + idx);
                        winners.incrementAndGet();
                    } catch (DomainException e) {
                        failures.incrementAndGet();
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                }));
            }
            ready.await();
            start.countDown();
            for (Future<?> f : futures) {
                f.get();
            }
        }

        assertThat(winners.get()).isEqualTo(1);
        assertThat(failures.get()).isEqualTo(threads - 1);
        assertThat(slot.snapshot().state()).isEqualTo(SlotState.config);
        assertThat(slot.snapshot().players()).hasSize(1);
    }

    @Test
    void concurrentJoinsNeverExceedMaxPlayers() throws Exception {
        Slot slot = new Slot(new SlotId(4), 5);
        PlayerToken owner = PlayerToken.random();
        slot.takeOwnership(owner, "Owner");
        slot.configure(owner, new SlotConfiguration("Stress", SlotColor.pink, true, false), deterministicRobot);

        int contenders = 64;
        CountDownLatch ready = new CountDownLatch(contenders);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger joined = new AtomicInteger();

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<?>> futures = new ArrayList<>(contenders);
            for (int i = 0; i < contenders; i++) {
                final int idx = i;
                futures.add(executor.submit(() -> {
                    ready.countDown();
                    try {
                        start.await();
                        slot.join(PlayerToken.random(), "J" + idx);
                        joined.incrementAndGet();
                    } catch (DomainException ignored) {
                        // expected once full
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                }));
            }
            ready.await();
            start.countDown();
            for (Future<?> f : futures) {
                f.get();
            }
        }

        assertThat(joined.get()).isEqualTo(4);
        assertThat(slot.snapshot().state()).isEqualTo(SlotState.full);
        assertThat(slot.snapshot().players()).hasSize(5);
    }
}
