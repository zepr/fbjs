package fr.zepr.fb.application.service;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.application.port.out.ArenaClientSession;
import fr.zepr.fb.application.port.out.ArenaCommand;
import fr.zepr.fb.application.port.out.ArenaOutboundPort;
import fr.zepr.fb.application.port.out.ArenaRepository;
import fr.zepr.fb.application.port.out.GameRepository;
import fr.zepr.fb.domain.model.DomainException;
import fr.zepr.fb.domain.model.DomainException.ErrorCode;
import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GameBoardInit;
import fr.zepr.fb.domain.model.GameId;
import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.Slot;
import fr.zepr.fb.domain.model.SlotColor;
import fr.zepr.fb.domain.model.SlotConfiguration;
import fr.zepr.fb.domain.model.SlotId;
import fr.zepr.fb.domain.model.SlotSnapshot;
import fr.zepr.fb.domain.service.GameBoardGenerator;
import fr.zepr.fb.domain.service.RobotSelector;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;

import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

public final class ArenaApplicationService implements ArenaUseCase {

    private static final Logger log = LoggerFactory.getLogger(ArenaApplicationService.class);

    private final ArenaRepository arenaRepository;
    private final GameRepository gameRepository;
    private final ArenaOutboundPort outbound;
    private final RobotSelector robotSelector;
    private final GameBoardGenerator boardGenerator;
    private final ArenaConfig config;
    private final Scheduler vtScheduler;

    public ArenaApplicationService(
            ArenaRepository arenaRepository,
            GameRepository gameRepository,
            ArenaOutboundPort outbound,
            RobotSelector robotSelector,
            GameBoardGenerator boardGenerator,
            ArenaConfig config,
            Scheduler vtScheduler
    ) {
        this.arenaRepository = Objects.requireNonNull(arenaRepository);
        this.gameRepository = Objects.requireNonNull(gameRepository);
        this.outbound = Objects.requireNonNull(outbound);
        this.robotSelector = Objects.requireNonNull(robotSelector);
        this.boardGenerator = Objects.requireNonNull(boardGenerator);
        this.config = Objects.requireNonNull(config);
        this.vtScheduler = Objects.requireNonNull(vtScheduler);
    }

    @Override
    public Mono<PlayerToken> openSession(String transportSessionId) {
        return Mono.fromCallable(() -> {
            ArenaClientSession session = arenaRepository.createSession(transportSessionId, config.defaultUsername());
            log.debug("[aid={}] Session Arena ouverte (token={})", transportSessionId, session.playerToken().value());
            return session.playerToken();
        }).subscribeOn(vtScheduler);
    }

    @Override
    public Mono<Void> connect(String transportSessionId, String username) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return null;
            }
            String effectiveName = normalizeConnectName(username);
            client.lock().lock();
            try {
                if (client.isClosed()) {
                    return null;
                }
                client.setPlayerName(effectiveName);
                client.setCurrentSlot(null);
                client.markRegistered();
                log.info("[aid={}] Connexion de {}", transportSessionId, effectiveName);
                return client.playerToken();
            } finally {
                client.lock().unlock();
            }
        }).subscribeOn(vtScheduler)
                .flatMap(token -> outbound.sendAck(transportSessionId, ArenaCommand.connect, true, token.value()));
    }

    @Override
    public Mono<Void> authenticate(String transportSessionId, String username) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return new AuthOutcome.Ignored();
            }
            try {
                String validName = validateUsername(username);
                Optional<SlotSnapshot> updatedSlot = Optional.empty();
                client.lock().lock();
                try {
                    if (client.isClosed()) {
                        return new AuthOutcome.Ignored();
                    }
                    client.setPlayerName(validName);
                    Optional<SlotId> currentSlotId = client.currentSlot();
                    if (currentSlotId.isPresent()) {
                        Slot slot = arenaRepository.findSlot(currentSlotId.get()).orElse(null);
                        if (slot != null) {
                            updatedSlot = slot.updatePlayerName(client.playerToken(), validName);
                        }
                    }
                } finally {
                    client.lock().unlock();
                }
                return new AuthOutcome.Succeeded(updatedSlot);
            } catch (DomainException e) {
                return new AuthOutcome.Failed(e.getMessage());
            }
        }).subscribeOn(vtScheduler)
                .flatMap(outcome -> switch (outcome) {
                    case AuthOutcome.Ignored() -> Mono.empty();
                    case AuthOutcome.Failed(String msg) ->
                            outbound.sendAck(transportSessionId, ArenaCommand.auth, false, msg);
                    case AuthOutcome.Succeeded(Optional<SlotSnapshot> updatedSlot) -> {
                        Mono<Void> ack = outbound.sendAck(transportSessionId, ArenaCommand.auth, true, null);
                        if (updatedSlot.isPresent()) {
                            yield ack.then(broadcastUpdate(updatedSlot.get()));
                        }
                        yield ack;
                    }
                });
    }

    @Override
    public Mono<Void> requestSlotList(String transportSessionId) {
        return Mono.fromCallable(() -> arenaRepository.allSlots().stream()
                .map(Slot::snapshot)
                .toList())
                .subscribeOn(vtScheduler)
                .flatMap(slots -> outbound.sendSlotList(transportSessionId, slots));
    }

    @Override
    public Mono<Void> ownSlot(String transportSessionId, String rawSlotIndex) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return new SlotActionOutcome.Ignored();
            }
            try {
                SlotId slotId = parseSlotId(rawSlotIndex);
                Slot slot = resolveSlot(slotId);

                SlotSnapshot snapshot;
                client.lock().lock();
                try {
                    if (client.isClosed()) {
                        return new SlotActionOutcome.Ignored();
                    }
                    if (client.currentSlot().isPresent()) {
                        throw new DomainException(ErrorCode.ALREADY_IN_SLOT, "Connected to another slot");
                    }
                    snapshot = slot.takeOwnership(client.playerToken(), client.playerName());
                    client.setCurrentSlot(slotId);
                } finally {
                    client.lock().unlock();
                }
                return new SlotActionOutcome.Succeeded(snapshot);
            } catch (DomainException e) {
                log.warn("[aid={}] Echec prise de possession du slot [{}]: {}",
                        transportSessionId, rawSlotIndex, e.getMessage());
                return new SlotActionOutcome.Failed(e.getMessage());
            }
        }).subscribeOn(vtScheduler)
                .flatMap(outcome -> sendAckAndBroadcastUpdate(transportSessionId, ArenaCommand.own, outcome));
    }

    @Override
    public Mono<Void> configureSlot(
            String transportSessionId,
            String title,
            String color,
            boolean chain,
            boolean robot
    ) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return new SlotActionOutcome.Ignored();
            }
            try {
                SlotColor slotColor = SlotColor.fromWireValue(color)
                        .orElseThrow(() -> new DomainException(ErrorCode.INVALID_SLOT_COLOR, "Invalid slot color"));
                String effectiveTitle = normalizeTitle(title);
                SlotConfiguration slotConfig = new SlotConfiguration(effectiveTitle, slotColor, chain, robot);

                SlotSnapshot snapshot;
                client.lock().lock();
                try {
                    if (client.isClosed()) {
                        return new SlotActionOutcome.Ignored();
                    }
                    SlotId slotId = client.currentSlot()
                            .orElseThrow(() -> new DomainException(ErrorCode.NOT_IN_SLOT, "Must join a slot"));
                    Slot slot = resolveSlot(slotId);
                    snapshot = slot.configure(client.playerToken(), slotConfig, robotSelector);
                } finally {
                    client.lock().unlock();
                }
                return new SlotActionOutcome.Succeeded(snapshot);
            } catch (DomainException e) {
                log.warn("[aid={}] Echec configuration slot: {}", transportSessionId, e.getMessage());
                return new SlotActionOutcome.Failed(e.getMessage());
            }
        }).subscribeOn(vtScheduler)
                .flatMap(outcome -> sendAckAndBroadcastUpdate(transportSessionId, ArenaCommand.set, outcome));
    }

    @Override
    public Mono<Void> joinSlot(String transportSessionId, String rawSlotIndex) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return new SlotActionOutcome.Ignored();
            }
            try {
                SlotId slotId = parseSlotId(rawSlotIndex);
                Slot slot = resolveSlot(slotId);

                SlotSnapshot snapshot;
                client.lock().lock();
                try {
                    if (client.isClosed()) {
                        return new SlotActionOutcome.Ignored();
                    }
                    if (client.currentSlot().isPresent()) {
                        throw new DomainException(ErrorCode.ALREADY_IN_SLOT, "Connected to another slot");
                    }
                    snapshot = slot.join(client.playerToken(), client.playerName());
                    client.setCurrentSlot(slotId);
                } finally {
                    client.lock().unlock();
                }
                return new SlotActionOutcome.Succeeded(snapshot);
            } catch (DomainException e) {
                log.warn("[aid={}] Echec ajout au slot [{}]: {}", transportSessionId, rawSlotIndex, e.getMessage());
                return new SlotActionOutcome.Failed(e.getMessage());
            }
        }).subscribeOn(vtScheduler)
                .flatMap(outcome -> sendAckAndBroadcastUpdate(transportSessionId, ArenaCommand.join, outcome));
    }

    @Override
    public Mono<Void> dismissSlot(String transportSessionId) {
        return Mono.fromCallable(() -> dismissInternal(transportSessionId, false))
                .subscribeOn(vtScheduler)
                .flatMap(outcome -> sendAckAndBroadcastUpdate(transportSessionId, ArenaCommand.dismiss, outcome));
    }

    @Override
    public Mono<Void> startGame(String transportSessionId) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return new StartOutcome.Ignored();
            }
            try {
                Slot.StartResult startResult;
                client.lock().lock();
                try {
                    if (client.isClosed()) {
                        return new StartOutcome.Ignored();
                    }
                    SlotId slotId = client.currentSlot()
                            .orElseThrow(() -> new DomainException(ErrorCode.NOT_IN_SLOT, "Must join a slot"));
                    Slot slot = resolveSlot(slotId);
                    startResult = slot.start(client.playerToken());
                } finally {
                    client.lock().unlock();
                }

                GameBoardInit boardInit = boardGenerator.generate();
                Game game = Game.create(GameId.random(), startResult.blueprint(), boardInit);
                gameRepository.registerGame(game);

                List<PlayerToken> humanTokens = startResult.blueprint().humans().stream()
                        .map(fr.zepr.fb.domain.model.GameSetupBlueprint.HumanEntry::token)
                        .toList();
                List<String> participantSessionIds = arenaRepository.findSessionIdsByPlayerTokens(humanTokens);

                log.info("[aid={}] Partie demarree pour slot {} (gameId={})",
                        transportSessionId, startResult.snapshot().id(), game.id().value());
                return new StartOutcome.Succeeded(startResult.snapshot(), participantSessionIds);
            } catch (DomainException e) {
                log.warn("[aid={}] Echec lancement de partie: {}", transportSessionId, e.getMessage());
                return new StartOutcome.Failed(e.getMessage());
            }
        }).subscribeOn(vtScheduler)
                .flatMap(outcome -> switch (outcome) {
                    case StartOutcome.Ignored() -> Mono.empty();
                    case StartOutcome.Failed(String msg) ->
                            outbound.sendAck(transportSessionId, ArenaCommand.start, false, msg);
                    case StartOutcome.Succeeded(SlotSnapshot snapshot, List<String> participantSessionIds) ->
                            outbound.sendStartAck(participantSessionIds)
                                    .then(broadcastUpdate(snapshot));
                });
    }

    @Override
    public Mono<Void> releaseSlotAfterGame(SlotId slotId, PlayerToken ownerToken) {
        return Mono.fromCallable(() -> {
            Slot slot = arenaRepository.findSlot(slotId).orElse(null);
            if (slot == null) {
                return Optional.<SlotSnapshot>empty();
            }
            Optional<Slot.DismissResult> reset = slot.forceResetIfOwnedBy(ownerToken);
            if (reset.isEmpty()) {
                return Optional.<SlotSnapshot>empty();
            }
            Slot.DismissResult result = reset.get();
            detachEvictedPlayers(slotId, result.evictedPlayers());
            return Optional.of(result.snapshot());
        }).subscribeOn(vtScheduler)
                .flatMap(maybeSnapshot -> maybeSnapshot.map(this::broadcastUpdate).orElseGet(Mono::empty));
    }

    @Override
    public Mono<Void> closeSession(String transportSessionId) {
        return Mono.fromCallable(() -> {
            ArenaClientSession client = arenaRepository.removeBySessionId(transportSessionId).orElse(null);
            if (client == null) {
                return Optional.<SlotSnapshot>empty();
            }

            SlotId slotId;
            client.lock().lock();
            try {
                client.markClosed();
                slotId = client.currentSlot().orElse(null);
                client.setCurrentSlot(null);
            } finally {
                client.lock().unlock();
            }

            if (slotId == null) {
                return Optional.<SlotSnapshot>empty();
            }

            Slot slot = arenaRepository.findSlot(slotId).orElse(null);
            if (slot == null) {
                return Optional.<SlotSnapshot>empty();
            }
            try {
                Slot.DismissResult result = slot.dismiss(client.playerToken(), true);
                detachEvictedPlayers(slotId, result.evictedPlayers());
                return Optional.of(result.snapshot());
            } catch (DomainException e) {
                log.debug("[aid={}] Slot {} deja libere a la deconnexion: {}",
                        transportSessionId, slotId.value(), e.getMessage());
                return Optional.<SlotSnapshot>empty();
            }
        }).subscribeOn(vtScheduler)
                .flatMap(maybeSnapshot -> maybeSnapshot.map(this::broadcastUpdate).orElseGet(Mono::empty));
    }

    @Override
    public ArenaMetrics metrics() {
        return new ArenaMetrics(
                arenaRepository.activeSessionCount(),
                arenaRepository.occupiedSlotCount(),
                arenaRepository.allSlots().size()
        );
    }

    private SlotActionOutcome dismissInternal(String transportSessionId, boolean force) {
        ArenaClientSession client = arenaRepository.findBySessionId(transportSessionId).orElse(null);
        if (client == null) {
            return new SlotActionOutcome.Ignored();
        }
        try {
            SlotId slotId;
            Slot.DismissResult result;
            client.lock().lock();
            try {
                if (client.isClosed()) {
                    return new SlotActionOutcome.Ignored();
                }
                slotId = client.currentSlot()
                        .orElseThrow(() -> new DomainException(ErrorCode.NOT_IN_SLOT, "Must join a slot"));
                Slot slot = resolveSlot(slotId);
                result = slot.dismiss(client.playerToken(), force);
                client.setCurrentSlot(null);
            } finally {
                client.lock().unlock();
            }

            // Detach all other evicted players AFTER releasing Slot.writeLock and client.lock
            detachEvictedPlayers(slotId, result.evictedPlayers());
            return new SlotActionOutcome.Succeeded(result.snapshot());
        } catch (DomainException e) {
            log.warn("[aid={}] Echec de sortie du slot: {}", transportSessionId, e.getMessage());
            return new SlotActionOutcome.Failed(e.getMessage());
        }
    }

    private void detachEvictedPlayers(SlotId slotId, List<PlayerToken> evictedPlayers) {
        for (PlayerToken token : evictedPlayers) {
            arenaRepository.findByPlayerToken(token)
                    .ifPresent(other -> other.clearSlotIfEquals(slotId));
        }
    }

    private Mono<Void> sendAckAndBroadcastUpdate(
            String transportSessionId,
            ArenaCommand command,
            SlotActionOutcome outcome
    ) {
        return switch (outcome) {
            case SlotActionOutcome.Ignored() -> Mono.empty();
            case SlotActionOutcome.Failed(String msg) ->
                    outbound.sendAck(transportSessionId, command, false, msg);
            case SlotActionOutcome.Succeeded(SlotSnapshot snapshot) ->
                    outbound.sendAck(transportSessionId, command, true, null)
                            .then(broadcastUpdate(snapshot));
        };
    }

    private Mono<Void> broadcastUpdate(SlotSnapshot snapshot) {
        Collection<String> recipients = arenaRepository.activeRegisteredSessionIds();
        return outbound.broadcastSlotUpdate(recipients, snapshot);
    }

    private SlotId parseSlotId(String rawIndex) {
        if (rawIndex == null || rawIndex.isBlank()) {
            throw new DomainException(ErrorCode.INVALID_SLOT_INDEX, "Invalid slot index");
        }
        try {
            int parsed = Integer.parseInt(rawIndex.trim());
            if (parsed < 0) {
                throw new DomainException(ErrorCode.INVALID_SLOT_INDEX, "Invalid slot index");
            }
            return new SlotId(parsed);
        } catch (NumberFormatException e) {
            throw new DomainException(ErrorCode.INVALID_SLOT_INDEX, "Invalid slot index");
        }
    }

    private Slot resolveSlot(SlotId slotId) {
        return arenaRepository.findSlot(slotId)
                .orElseThrow(() -> new DomainException(ErrorCode.INVALID_SLOT_INDEX, "Invalid slot index"));
    }

    private String normalizeConnectName(String username) {
        if (username == null || username.isBlank()) {
            return config.defaultUsername();
        }
        String trimmed = username.trim();
        if (trimmed.length() > config.maxUsernameLength()) {
            return trimmed.substring(0, config.maxUsernameLength());
        }
        return trimmed;
    }

    private String validateUsername(String username) {
        if (username == null) {
            throw new DomainException(ErrorCode.INVALID_USERNAME, "Aucun nom renseigné");
        }
        String trimmed = username.trim();
        if (trimmed.length() < config.minUsernameLength()) {
            throw new DomainException(ErrorCode.INVALID_USERNAME, "Aucun nom renseigné");
        }
        if (trimmed.length() > config.maxUsernameLength()) {
            throw new DomainException(
                    ErrorCode.INVALID_USERNAME,
                    "Pseudo trop long (" + config.maxUsernameLength() + " caractères max)"
            );
        }
        return trimmed;
    }

    private String normalizeTitle(String title) {
        if (title == null || title.isBlank()) {
            return config.defaultSlotTitle();
        }
        String trimmed = title.trim();
        if (trimmed.length() > config.maxTitleLength()) {
            return trimmed.substring(0, config.maxTitleLength());
        }
        return trimmed;
    }

    private sealed interface AuthOutcome {
        record Ignored() implements AuthOutcome {
        }

        record Failed(String message) implements AuthOutcome {
        }

        record Succeeded(Optional<SlotSnapshot> updatedSlot) implements AuthOutcome {
        }
    }

    private sealed interface SlotActionOutcome {
        record Ignored() implements SlotActionOutcome {
        }

        record Failed(String message) implements SlotActionOutcome {
        }

        record Succeeded(SlotSnapshot snapshot) implements SlotActionOutcome {
        }
    }

    private sealed interface StartOutcome {
        record Ignored() implements StartOutcome {
        }

        record Failed(String message) implements StartOutcome {
        }

        record Succeeded(SlotSnapshot snapshot, List<String> participantSessionIds) implements StartOutcome {
        }
    }
}
