package fr.zepr.fb.application.service;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.application.port.out.GameOutboundPort;
import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GameBoardInit;
import fr.zepr.fb.domain.model.GameId;
import fr.zepr.fb.domain.model.GamePlayerId;
import fr.zepr.fb.domain.model.GameSetupBlueprint;
import fr.zepr.fb.domain.model.GameSetupBlueprint.HumanEntry;
import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.SlotId;
import fr.zepr.fb.infrastructure.adapter.out.memory.InMemoryGameRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;
import reactor.core.scheduler.Schedulers;
import reactor.test.StepVerifier;

import java.util.Collection;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

class GameApplicationServiceTest {

    private ExecutorService executor;
    private Scheduler scheduler;
    private InMemoryGameRepository gameRepository;
    private RecordingGameOutbound outbound;
    private List<String> releasedSlots;
    private GameApplicationService service;

    @BeforeEach
    void setUp() {
        executor = Executors.newVirtualThreadPerTaskExecutor();
        scheduler = Schedulers.fromExecutorService(executor, "game-test-vt");
        gameRepository = new InMemoryGameRepository();
        outbound = new RecordingGameOutbound();
        releasedSlots = new CopyOnWriteArrayList<>();

        ArenaUseCase arenaStub = new ArenaUseCase() {
            @Override public Mono<PlayerToken> openSession(String id) { return Mono.empty(); }
            @Override public Mono<Void> connect(String id, String name) { return Mono.empty(); }
            @Override public Mono<Void> authenticate(String id, String name) { return Mono.empty(); }
            @Override public Mono<Void> requestSlotList(String id) { return Mono.empty(); }
            @Override public Mono<Void> ownSlot(String id, String idx) { return Mono.empty(); }
            @Override public Mono<Void> configureSlot(String id, String t, String c, boolean ch, boolean r) { return Mono.empty(); }
            @Override public Mono<Void> joinSlot(String id, String idx) { return Mono.empty(); }
            @Override public Mono<Void> dismissSlot(String id) { return Mono.empty(); }
            @Override public Mono<Void> startGame(String id) { return Mono.empty(); }
            @Override public Mono<Void> releaseSlotAfterGame(SlotId slotId, PlayerToken ownerToken) {
                return Mono.fromRunnable(() -> releasedSlots.add(slotId.value() + ":" + ownerToken.value()));
            }
            @Override public Mono<Void> closeSession(String id) { return Mono.empty(); }
            @Override public ArenaMetrics metrics() { return new ArenaMetrics(0, 0, 12); }
        };

        service = new GameApplicationService(gameRepository, outbound, arenaStub, scheduler);
    }

    @AfterEach
    void tearDown() {
        scheduler.dispose();
        executor.close();
    }

    @Test
    void sendsConfigBeforeStartRelaysPeerMessagesAndReleasesSlotOnVictory() {
        PlayerToken owner = PlayerToken.random();
        PlayerToken guest = PlayerToken.random();
        Game game = Game.create(
                GameId.random(),
                new GameSetupBlueprint(
                        new SlotId(3),
                        "Test",
                        true,
                        owner,
                        List.of(new HumanEntry(owner, "Alice"), new HumanEntry(guest, "Bob")),
                        null
                ),
                new GameBoardInit(1, 2, List.of("12345678", "1234567", "12345678", "1234567", "12345678"), 101L)
        );
        gameRepository.registerGame(game);

        StepVerifier.create(service.openSession("g1")).verifyComplete();
        StepVerifier.create(service.openSession("g2")).verifyComplete();
        StepVerifier.create(service.connectPlayer("g1", owner.value())).verifyComplete();
        StepVerifier.create(service.connectPlayer("g2", guest.value())).verifyComplete();

        assertThat(outbound.events).containsExactly(
                "CONFIG:g1",
                "CONFIG:g2",
                "START:2"
        );
        outbound.events.clear();

        StepVerifier.create(service.relayPeerPayload("g1", "{\"action\":\"fire\",\"token\":\"p1\"}")).verifyComplete();
        assertThat(outbound.events).containsExactly("RELAY:[g2]:{\"action\":\"fire\",\"token\":\"p1\"}");
        outbound.events.clear();

        StepVerifier.create(service.reportLost("g2", "p2")).verifyComplete();
        assertThat(outbound.events).containsExactly("VICTORY:2:p1");
        assertThat(gameRepository.runningGameCount()).isZero();
        assertThat(releasedSlots).containsExactly("3:" + owner.value());
    }

    @Test
    void closeSessionIsIdempotentAndSendsGameTokenForDisconnectedPlayer() {
        PlayerToken owner = PlayerToken.random();
        PlayerToken guest = PlayerToken.random();
        Game game = Game.create(
                GameId.random(),
                new GameSetupBlueprint(
                        new SlotId(5),
                        "DisconnectTest",
                        false,
                        owner,
                        List.of(new HumanEntry(owner, "Alice"), new HumanEntry(guest, "Bob")),
                        null
                ),
                new GameBoardInit(3, 4, List.of("12345678", "1234567", "12345678", "1234567", "12345678"), 202L)
        );
        gameRepository.registerGame(game);

        service.openSession("g1").block();
        service.openSession("g2").block();
        service.connectPlayer("g1", owner.value()).block();
        service.connectPlayer("g2", guest.value()).block();
        outbound.events.clear();

        StepVerifier.create(service.closeSession("g2")).verifyComplete();
        StepVerifier.create(service.closeSession("g2")).verifyComplete(); // duplicate close ignored

        assertThat(outbound.events).containsExactly(
                "DISCONNECTED:[g1]:p2",
                "VICTORY:1:p1"
        );
        assertThat(gameRepository.runningGameCount()).isZero();
        assertThat(releasedSlots).containsExactly("5:" + owner.value());
    }

    private static final class RecordingGameOutbound implements GameOutboundPort {
        final List<String> events = new CopyOnWriteArrayList<>();

        @Override
        public Mono<Void> sendConfig(String sessionId, Game.GameConfigView config) {
            events.add("CONFIG:" + sessionId);
            return Mono.empty();
        }

        @Override
        public Mono<Void> sendStart(Collection<String> sessionIds) {
            events.add("START:" + sessionIds.size());
            return Mono.empty();
        }

        @Override
        public Mono<Void> sendVictory(Collection<String> sessionIds, GamePlayerId winner) {
            events.add("VICTORY:" + sessionIds.size() + ":" + winner.value());
            return Mono.empty();
        }

        @Override
        public Mono<Void> sendDisconnected(Collection<String> sessionIds, GamePlayerId disconnectedPlayer) {
            events.add("DISCONNECTED:" + sessionIds + ":" + disconnectedPlayer.value());
            return Mono.empty();
        }

        @Override
        public Mono<Void> relayRawPayload(Collection<String> sessionIds, String rawPayload) {
            events.add("RELAY:" + sessionIds + ":" + rawPayload);
            return Mono.empty();
        }

        @Override
        public Mono<Void> closeSessions(Collection<String> sessionIds) {
            events.add("CLOSE:" + sessionIds);
            return Mono.empty();
        }
    }
}
