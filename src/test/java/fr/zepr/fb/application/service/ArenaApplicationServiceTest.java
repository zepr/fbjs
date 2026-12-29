package fr.zepr.fb.application.service;

import fr.zepr.fb.application.port.out.ArenaCommand;
import fr.zepr.fb.application.port.out.ArenaOutboundPort;
import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.SlotSnapshot;
import fr.zepr.fb.domain.model.SlotState;
import fr.zepr.fb.domain.service.GameBoardGenerator;
import fr.zepr.fb.domain.service.RobotSelector;
import fr.zepr.fb.infrastructure.adapter.out.memory.InMemoryArenaRepository;
import fr.zepr.fb.infrastructure.adapter.out.memory.InMemoryGameRepository;
import fr.zepr.fb.infrastructure.config.FbjsProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;
import reactor.core.scheduler.Schedulers;
import reactor.test.StepVerifier;

import java.util.Collection;
import java.util.List;
import java.util.Random;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

class ArenaApplicationServiceTest {

    private ExecutorService executor;
    private Scheduler scheduler;
    private RecordingArenaOutbound outbound;
    private InMemoryArenaRepository arenaRepository;
    private InMemoryGameRepository gameRepository;
    private ArenaApplicationService service;

    @BeforeEach
    void setUp() {
        executor = Executors.newVirtualThreadPerTaskExecutor();
        scheduler = Schedulers.fromExecutorService(executor, "test-vt");
        outbound = new RecordingArenaOutbound();
        FbjsProperties props = testProperties();
        arenaRepository = new InMemoryArenaRepository(props);
        gameRepository = new InMemoryGameRepository();
        service = new ArenaApplicationService(
                arenaRepository,
                gameRepository,
                outbound,
                new RobotSelector(new Random(1L)),
                new GameBoardGenerator(new Random(2L)),
                new ArenaConfig("Anonymous", "Pas d'inspiration", 2, 16, 16),
                scheduler
        );
    }

    @AfterEach
    void tearDown() {
        scheduler.dispose();
        executor.close();
    }

    @Test
    void listIsUnicastAndAuthUpdatesSlotWithoutPassword() {
        StepVerifier.create(service.openSession("s1")).expectNextCount(1).verifyComplete();
        StepVerifier.create(service.openSession("s2")).expectNextCount(1).verifyComplete();
        StepVerifier.create(service.connect("s1", "Alice")).verifyComplete();
        StepVerifier.create(service.connect("s2", "Bob")).verifyComplete();
        outbound.events.clear();

        StepVerifier.create(service.requestSlotList("s1")).verifyComplete();
        assertThat(outbound.events).containsExactly("LIST:s1");
        outbound.events.clear();

        StepVerifier.create(service.ownSlot("s1", "0")).verifyComplete();
        assertThat(outbound.events).containsExactly("ACK:s1:own:true", "UPDATE:2:config");
        outbound.events.clear();

        // Trying to own a second slot fails cleanly
        StepVerifier.create(service.ownSlot("s1", "1")).verifyComplete();
        assertThat(outbound.events).containsExactly("ACK:s1:own:false");
        outbound.events.clear();

        // Auth without password renames player and broadcasts slot update
        StepVerifier.create(service.authenticate("s1", "Alicia")).verifyComplete();
        assertThat(outbound.events).containsExactly("ACK:s1:auth:true", "UPDATE:2:config");
        assertThat(arenaRepository.allSlots().get(0).snapshot().players()).containsExactly("Alicia");
    }

    @Test
    void invalidSlotIndexReturnsErrorAckInsteadOfSilentFailure() {
        StepVerifier.create(service.openSession("s1")).expectNextCount(1).verifyComplete();
        StepVerifier.create(service.connect("s1", "Alice")).verifyComplete();
        outbound.events.clear();

        StepVerifier.create(service.ownSlot("s1", "not-a-number")).verifyComplete();
        assertThat(outbound.events).containsExactly("ACK:s1:own:false");
        outbound.events.clear();

        StepVerifier.create(service.ownSlot("s1", "99")).verifyComplete();
        assertThat(outbound.events).containsExactly("ACK:s1:own:false");
    }

    @Test
    void closingOwnerSessionFreesSlotAndUpdatesOtherPlayers() {
        StepVerifier.create(service.openSession("s1")).expectNextCount(1).verifyComplete();
        StepVerifier.create(service.openSession("s2")).expectNextCount(1).verifyComplete();
        StepVerifier.create(service.connect("s1", "Alice")).verifyComplete();
        StepVerifier.create(service.connect("s2", "Bob")).verifyComplete();
        StepVerifier.create(service.ownSlot("s1", "0")).verifyComplete();
        StepVerifier.create(service.configureSlot("s1", "Fun", "pink", true, false)).verifyComplete();
        StepVerifier.create(service.joinSlot("s2", "0")).verifyComplete();
        outbound.events.clear();

        StepVerifier.create(service.closeSession("s1")).verifyComplete();
        assertThat(arenaRepository.allSlots().get(0).snapshot().state()).isEqualTo(SlotState.empty);
        assertThat(outbound.events).containsExactly("UPDATE:1:empty");

        // Bob was evicted cleanly and can now own slot 0
        StepVerifier.create(service.ownSlot("s2", "0")).verifyComplete();
        assertThat(arenaRepository.allSlots().get(0).snapshot().players()).containsExactly("Bob");
    }

    @Test
    void startAndReleaseAfterGameWorkOutsideSlotLock() {
        PlayerToken t1 = service.openSession("s1").block();
        service.openSession("s2").block();
        service.connect("s1", "Alice").block();
        service.connect("s2", "Bob").block();
        service.ownSlot("s1", "0").block();
        service.configureSlot("s1", "Match", "green", true, false).block();
        service.joinSlot("s2", "0").block();
        outbound.events.clear();

        StepVerifier.create(service.startGame("s1")).verifyComplete();
        assertThat(outbound.events).containsExactly("START:2", "UPDATE:2:run");
        assertThat(gameRepository.runningGameCount()).isEqualTo(1);
        outbound.events.clear();

        StepVerifier.create(service.releaseSlotAfterGame(
                arenaRepository.allSlots().get(0).id(), t1
        )).verifyComplete();
        assertThat(arenaRepository.allSlots().get(0).snapshot().state()).isEqualTo(SlotState.empty);
        assertThat(outbound.events).containsExactly("UPDATE:2:empty");
    }

    private static FbjsProperties testProperties() {
        return new FbjsProperties() {
            @Override
            public int getNbSlots() { return 12; }
            @Override
            public int getMaxPlayersPerSlot() { return 5; }
            @Override
            public String getDefaultUsername() { return "Anonymous"; }
            @Override
            public String getDefaultSlotTitle() { return "Pas d'inspiration"; }
            @Override
            public int getMinUsernameLength() { return 2; }
            @Override
            public int getMaxUsernameLength() { return 16; }
            @Override
            public int getMaxTitleLength() { return 16; }
        };
    }

    private static final class RecordingArenaOutbound implements ArenaOutboundPort {
        final List<String> events = new CopyOnWriteArrayList<>();

        @Override
        public Mono<Void> sendAck(String sessionId, ArenaCommand command, boolean success, String message) {
            events.add("ACK:" + sessionId + ":" + command.name() + ":" + success);
            return Mono.empty();
        }

        @Override
        public Mono<Void> sendSlotList(String sessionId, List<SlotSnapshot> slots) {
            events.add("LIST:" + sessionId);
            return Mono.empty();
        }

        @Override
        public Mono<Void> broadcastSlotUpdate(Collection<String> sessionIds, SlotSnapshot slot) {
            events.add("UPDATE:" + sessionIds.size() + ":" + slot.state().name());
            return Mono.empty();
        }

        @Override
        public Mono<Void> sendStartAck(Collection<String> sessionIds) {
            events.add("START:" + sessionIds.size());
            return Mono.empty();
        }
    }
}
