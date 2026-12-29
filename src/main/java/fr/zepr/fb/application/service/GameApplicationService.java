package fr.zepr.fb.application.service;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.application.port.in.GameUseCase;
import fr.zepr.fb.application.port.out.GameOutboundPort;
import fr.zepr.fb.application.port.out.GameRepository;
import fr.zepr.fb.application.port.out.GameSessionBinding;
import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GamePlayerId;
import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.SlotId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

public final class GameApplicationService implements GameUseCase {

    private static final Logger log = LoggerFactory.getLogger(GameApplicationService.class);

    private final GameRepository gameRepository;
    private final GameOutboundPort outbound;
    private final ArenaUseCase arenaUseCase;
    private final Scheduler vtScheduler;

    public GameApplicationService(
            GameRepository gameRepository,
            GameOutboundPort outbound,
            ArenaUseCase arenaUseCase,
            Scheduler vtScheduler
    ) {
        this.gameRepository = Objects.requireNonNull(gameRepository);
        this.outbound = Objects.requireNonNull(outbound);
        this.arenaUseCase = Objects.requireNonNull(arenaUseCase);
        this.vtScheduler = Objects.requireNonNull(vtScheduler);
    }

    @Override
    public Mono<Void> openSession(String transportSessionId) {
        return Mono.fromRunnable(() -> {
            gameRepository.createSessionBinding(transportSessionId);
            log.debug("[gid={}] Session Game ouverte", transportSessionId);
        }).subscribeOn(vtScheduler).then();
    }

    @Override
    public Mono<Void> connectPlayer(String transportSessionId, String rawArenaToken) {
        return Mono.fromCallable(() -> {
            GameSessionBinding binding = gameRepository.findBindingBySessionId(transportSessionId).orElse(null);
            if (binding == null || rawArenaToken == null || rawArenaToken.isBlank()) {
                return new ConnectResult.Ignored();
            }

            PlayerToken token = new PlayerToken(rawArenaToken);
            Game game = gameRepository.findGameByPlayerToken(token).orElse(null);
            if (game == null) {
                log.warn("[gid={}] Aucune partie associee au token {}", transportSessionId, rawArenaToken);
                return new ConnectResult.Ignored();
            }

            Game.ConnectOutcome outcome = game.connectHuman(token);
            return switch (outcome) {
                case Game.ConnectOutcome.Rejected(String reason) -> {
                    log.warn("[gid={}] Connexion refusee pour token {}: {}", transportSessionId, rawArenaToken, reason);
                    yield new ConnectResult.Ignored();
                }
                case Game.ConnectOutcome.Connected(
                        Game.GameConfigView config,
                        boolean startTriggered,
                        Set<PlayerToken> allConnectedHumans
                ) -> {
                    binding.bind(token, game.id());
                    gameRepository.bindPlayerSession(game.id(), token, transportSessionId);
                    List<String> startRecipients = startTriggered
                            ? gameRepository.findSessionIds(allConnectedHumans)
                            : List.of();
                    yield new ConnectResult.Accepted(config, startTriggered, startRecipients);
                }
            };
        }).subscribeOn(vtScheduler)
                .flatMap(result -> switch (result) {
                    case ConnectResult.Ignored() -> Mono.empty();
                    case ConnectResult.Accepted(
                            Game.GameConfigView config,
                            boolean startTriggered,
                            List<String> startRecipients
                    ) -> {
                        Mono<Void> sendConfig = outbound.sendConfig(transportSessionId, config);
                        if (startTriggered) {
                            yield sendConfig.then(outbound.sendStart(startRecipients));
                        }
                        yield sendConfig;
                    }
                });
    }

    @Override
    public Mono<Void> reportLost(String transportSessionId, String rawGameToken) {
        return Mono.fromCallable(() -> {
            GameSessionBinding binding = gameRepository.findBindingBySessionId(transportSessionId).orElse(null);
            if (binding == null || binding.gameId().isEmpty()) {
                return new LostResult.Ignored();
            }
            GamePlayerId target = GamePlayerId.parse(rawGameToken).orElse(null);
            if (target == null) {
                log.warn("[gid={}] Format de gameToken invalide: {}", transportSessionId, rawGameToken);
                return new LostResult.Ignored();
            }
            Game game = gameRepository.findGameById(binding.gameId().get()).orElse(null);
            if (game == null) {
                return new LostResult.Ignored();
            }

            Game.LostOutcome outcome = game.markLost(target);
            return switch (outcome) {
                case Game.LostOutcome.Ignored(), Game.LostOutcome.Continues() -> new LostResult.Ignored();
                case Game.LostOutcome.Victory(
                        GamePlayerId winner,
                        Set<PlayerToken> connectedHumans,
                        SlotId slotId,
                        PlayerToken ownerToken
                ) -> {
                    List<String> recipients = gameRepository.findSessionIds(connectedHumans);
                    gameRepository.removeGame(game);
                    yield new LostResult.Victory(winner, recipients, slotId, ownerToken);
                }
            };
        }).subscribeOn(vtScheduler)
                .flatMap(result -> switch (result) {
                    case LostResult.Ignored() -> Mono.empty();
                    case LostResult.Victory(
                            GamePlayerId winner,
                            List<String> recipients,
                            SlotId slotId,
                            PlayerToken ownerToken
                    ) -> outbound.sendVictory(recipients, winner)
                            .then(arenaUseCase.releaseSlotAfterGame(slotId, ownerToken));
                });
    }

    @Override
    public Mono<Void> relayPeerPayload(String transportSessionId, String rawPayload) {
        return Mono.fromCallable(() -> {
            GameSessionBinding binding = gameRepository.findBindingBySessionId(transportSessionId).orElse(null);
            if (binding == null || binding.gameId().isEmpty() || binding.playerToken().isEmpty()) {
                return List.<String>of();
            }
            Game game = gameRepository.findGameById(binding.gameId().get()).orElse(null);
            if (game == null) {
                return List.<String>of();
            }
            Set<PlayerToken> opponents = game.activeOpponentTokens(binding.playerToken().get());
            if (opponents.isEmpty()) {
                return List.<String>of();
            }
            return gameRepository.findSessionIds(opponents);
        }).subscribeOn(vtScheduler)
                .flatMap(recipients -> recipients.isEmpty()
                        ? Mono.empty()
                        : outbound.relayRawPayload(recipients, rawPayload));
    }

    @Override
    public Mono<Void> closeSession(String transportSessionId) {
        return Mono.fromCallable(() -> {
            GameSessionBinding binding = gameRepository.removeBindingBySessionId(transportSessionId).orElse(null);
            if (binding == null || !binding.markClosedOnce()) {
                return new DisconnectResult.NoAction();
            }
            if (binding.gameId().isEmpty() || binding.playerToken().isEmpty()) {
                return new DisconnectResult.NoAction();
            }
            Game game = gameRepository.findGameById(binding.gameId().get()).orElse(null);
            if (game == null) {
                return new DisconnectResult.NoAction();
            }

            PlayerToken leavingToken = binding.playerToken().get();
            Game.DisconnectOutcome outcome = game.disconnectHuman(leavingToken);
            return switch (outcome) {
                case Game.DisconnectOutcome.NoAction() -> new DisconnectResult.NoAction();
                case Game.DisconnectOutcome.OwnerLeft(
                        Set<PlayerToken> remainingConnected,
                        SlotId slotId,
                        PlayerToken ownerToken
                ) -> {
                    List<String> toClose = gameRepository.findSessionIds(remainingConnected);
                    gameRepository.removeGame(game);
                    log.info("[gid={}] Fin de partie (proprietaire deconnecte, slot={})",
                            transportSessionId, slotId.value());
                    yield new DisconnectResult.OwnerLeft(toClose, slotId, ownerToken);
                }
                case Game.DisconnectOutcome.ParticipantLeft(
                        GamePlayerId disconnectedGameToken,
                        Optional<GamePlayerId> winner,
                        Set<PlayerToken> remainingConnected,
                        Optional<SlotId> slotToRelease,
                        PlayerToken ownerToken
                ) -> {
                    List<String> recipients = gameRepository.findSessionIds(remainingConnected);
                    if (winner.isPresent()) {
                        gameRepository.removeGame(game);
                    }
                    log.info("[gid={}] Joueur {} deconnecte (gagnant={})",
                            transportSessionId, disconnectedGameToken.value(), winner.map(GamePlayerId::value).orElse("aucun"));
                    yield new DisconnectResult.ParticipantLeft(
                            disconnectedGameToken,
                            winner,
                            recipients,
                            slotToRelease,
                            ownerToken
                    );
                }
            };
        }).subscribeOn(vtScheduler)
                .flatMap(result -> switch (result) {
                    case DisconnectResult.NoAction() -> Mono.empty();
                    case DisconnectResult.OwnerLeft(
                            List<String> toClose,
                            SlotId slotId,
                            PlayerToken ownerToken
                    ) -> outbound.closeSessions(toClose)
                            .then(arenaUseCase.releaseSlotAfterGame(slotId, ownerToken));
                    case DisconnectResult.ParticipantLeft(
                            GamePlayerId disconnectedGameToken,
                            Optional<GamePlayerId> winner,
                            List<String> recipients,
                            Optional<SlotId> slotToRelease,
                            PlayerToken ownerToken
                    ) -> {
                        Mono<Void> flow = outbound.sendDisconnected(recipients, disconnectedGameToken);
                        if (winner.isPresent()) {
                            flow = flow.then(outbound.sendVictory(recipients, winner.get()));
                        }
                        if (slotToRelease.isPresent()) {
                            flow = flow.then(arenaUseCase.releaseSlotAfterGame(slotToRelease.get(), ownerToken));
                        }
                        yield flow;
                    }
                });
    }

    @Override
    public GameMetrics metrics() {
        return new GameMetrics(gameRepository.runningGameCount(), gameRepository.activeSessionCount());
    }

    private sealed interface ConnectResult {
        record Ignored() implements ConnectResult {
        }

        record Accepted(
                Game.GameConfigView config,
                boolean startTriggered,
                List<String> startRecipients
        ) implements ConnectResult {
        }
    }

    private sealed interface LostResult {
        record Ignored() implements LostResult {
        }

        record Victory(
                GamePlayerId winner,
                List<String> recipients,
                SlotId slotId,
                PlayerToken ownerToken
        ) implements LostResult {
        }
    }

    private sealed interface DisconnectResult {
        record NoAction() implements DisconnectResult {
        }

        record OwnerLeft(
                List<String> sessionsToClose,
                SlotId slotId,
                PlayerToken ownerToken
        ) implements DisconnectResult {
        }

        record ParticipantLeft(
                GamePlayerId disconnectedGameToken,
                Optional<GamePlayerId> winner,
                List<String> recipients,
                Optional<SlotId> slotToRelease,
                PlayerToken ownerToken
        ) implements DisconnectResult {
        }
    }
}
