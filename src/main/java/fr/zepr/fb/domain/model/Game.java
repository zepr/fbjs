package fr.zepr.fb.domain.model;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.locks.ReentrantReadWriteLock;

public final class Game {

    private final GameId id;
    private final SlotId slotId;
    private final String name;
    private final boolean chainReaction;
    private final GameBoardInit boardInit;
    private final PlayerToken ownerToken;
    private final List<GameParticipant> participants;
    private final Map<PlayerToken, GameParticipant> humansByToken;
    private final int humanCount;

    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();
    private final Set<PlayerToken> connectedHumans = new LinkedHashSet<>();
    private final Set<GamePlayerId> remainingPlayers = new LinkedHashSet<>();
    private boolean started;
    private boolean finished;

    private Game(
            GameId id,
            SlotId slotId,
            String name,
            boolean chainReaction,
            GameBoardInit boardInit,
            PlayerToken ownerToken,
            List<GameParticipant> participants
    ) {
        this.id = Objects.requireNonNull(id, "id must not be null");
        this.slotId = Objects.requireNonNull(slotId, "slotId must not be null");
        this.name = Objects.requireNonNull(name, "name must not be null");
        this.chainReaction = chainReaction;
        this.boardInit = Objects.requireNonNull(boardInit, "boardInit must not be null");
        this.ownerToken = Objects.requireNonNull(ownerToken, "ownerToken must not be null");
        this.participants = List.copyOf(participants);

        Map<PlayerToken, GameParticipant> byToken = new LinkedHashMap<>();
        for (GameParticipant p : this.participants) {
            this.remainingPlayers.add(p.gameToken());
            if (!p.cpu()) {
                byToken.put(p.arenaToken(), p);
            }
        }
        this.humansByToken = Map.copyOf(byToken);
        this.humanCount = byToken.size();
    }

    public static Game create(GameId id, GameSetupBlueprint blueprint, GameBoardInit boardInit) {
        Objects.requireNonNull(blueprint, "blueprint must not be null");
        List<GameParticipant> participants = new ArrayList<>();

        List<GameSetupBlueprint.HumanEntry> humans = blueprint.humans();
        int idx = 1;
        for (int i = 0; i < humans.size(); i++) {
            GameSetupBlueprint.HumanEntry human = humans.get(i);
            participants.add(new GameParticipant(
                    GamePlayerId.ofOneBasedIndex(idx++),
                    human.token(),
                    human.name(),
                    false
            ));
            if (i == 0 && blueprint.robotName() != null) {
                participants.add(new GameParticipant(
                        GamePlayerId.ofOneBasedIndex(idx++),
                        null,
                        blueprint.robotName(),
                        true
                ));
            }
        }

        return new Game(
                id,
                blueprint.slotId(),
                blueprint.title(),
                blueprint.chainReaction(),
                boardInit,
                blueprint.ownerToken(),
                participants
        );
    }

    public GameId id() {
        return id;
    }

    public SlotId slotId() {
        return slotId;
    }

    public String name() {
        return name;
    }

    public PlayerToken ownerToken() {
        return ownerToken;
    }

    public List<GameParticipant> participants() {
        return participants;
    }

    public boolean isFinished() {
        lock.readLock().lock();
        try {
            return finished;
        } finally {
            lock.readLock().unlock();
        }
    }

    public int connectedHumanCount() {
        lock.readLock().lock();
        try {
            return connectedHumans.size();
        } finally {
            lock.readLock().unlock();
        }
    }

    public ConnectOutcome connectHuman(PlayerToken token) {
        Objects.requireNonNull(token, "token must not be null");
        GameParticipant requester = humansByToken.get(token);
        if (requester == null) {
            return new ConnectOutcome.Rejected("Unknown player for this game");
        }

        lock.writeLock().lock();
        try {
            if (finished) {
                return new ConnectOutcome.Rejected("Game already finished");
            }
            if (!connectedHumans.add(token)) {
                return new ConnectOutcome.Rejected("Player already connected");
            }

            boolean startTriggered = false;
            if (!started && connectedHumans.size() == humanCount) {
                started = true;
                startTriggered = true;
            }

            GameConfigView config = buildConfigFor(requester);
            return new ConnectOutcome.Connected(config, startTriggered, Set.copyOf(connectedHumans));
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Set<PlayerToken> activeOpponentTokens(PlayerToken sender) {
        Objects.requireNonNull(sender, "sender must not be null");
        lock.readLock().lock();
        try {
            if (!started || finished) {
                return Set.of();
            }
            Set<PlayerToken> opponents = new LinkedHashSet<>(connectedHumans.size());
            for (PlayerToken connected : connectedHumans) {
                if (!connected.equals(sender)) {
                    opponents.add(connected);
                }
            }
            return Set.copyOf(opponents);
        } finally {
            lock.readLock().unlock();
        }
    }

    public LostOutcome markLost(GamePlayerId target) {
        Objects.requireNonNull(target, "target must not be null");

        lock.writeLock().lock();
        try {
            if (finished || remainingPlayers.size() <= 1) {
                return new LostOutcome.Ignored();
            }
            if (!remainingPlayers.remove(target)) {
                return new LostOutcome.Ignored();
            }
            if (remainingPlayers.size() == 1) {
                finished = true;
                GamePlayerId winner = remainingPlayers.iterator().next();
                return new LostOutcome.Victory(winner, Set.copyOf(connectedHumans), slotId, ownerToken);
            }
            return new LostOutcome.Continues();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public DisconnectOutcome disconnectHuman(PlayerToken token) {
        Objects.requireNonNull(token, "token must not be null");
        GameParticipant participant = humansByToken.get(token);

        lock.writeLock().lock();
        try {
            connectedHumans.remove(token);
            if (finished || participant == null) {
                return new DisconnectOutcome.NoAction();
            }

            if (token.equals(ownerToken)) {
                finished = true;
                Set<PlayerToken> toClose = Set.copyOf(connectedHumans);
                return new DisconnectOutcome.OwnerLeft(toClose, slotId, ownerToken);
            }

            remainingPlayers.remove(participant.gameToken());
            Optional<GamePlayerId> winner = Optional.empty();
            Optional<SlotId> slotToRelease = Optional.empty();
            if (remainingPlayers.size() == 1) {
                finished = true;
                winner = Optional.of(remainingPlayers.iterator().next());
                slotToRelease = Optional.of(slotId);
            }

            return new DisconnectOutcome.ParticipantLeft(
                    participant.gameToken(),
                    winner,
                    Set.copyOf(connectedHumans),
                    slotToRelease,
                    ownerToken
            );
        } finally {
            lock.writeLock().unlock();
        }
    }

    private GameConfigView buildConfigFor(GameParticipant requester) {
        boolean requesterIsOwner = ownerToken.equals(requester.arenaToken());
        List<PlayerView> views = new ArrayList<>(participants.size());

        for (GameParticipant p : participants) {
            PlayerRole role;
            if (p.gameToken().equals(requester.gameToken())) {
                role = PlayerRole.player;
            } else if (requesterIsOwner && p.cpu()) {
                role = PlayerRole.cpu;
            } else {
                role = PlayerRole.opponent;
            }
            views.add(new PlayerView(p.gameToken(), p.name(), role));
        }

        return new GameConfigView(chainReaction, boardInit, views);
    }

    public record PlayerView(GamePlayerId gameToken, String name, PlayerRole role) {
    }

    public record GameConfigView(boolean chainReaction, GameBoardInit boardInit, List<PlayerView> players) {
        public GameConfigView {
            players = List.copyOf(players);
        }
    }

    public sealed interface ConnectOutcome {
        record Connected(GameConfigView config, boolean startTriggered, Set<PlayerToken> allConnectedHumans)
                implements ConnectOutcome {
            public Connected {
                allConnectedHumans = Set.copyOf(allConnectedHumans);
            }
        }

        record Rejected(String reason) implements ConnectOutcome {
        }
    }

    public sealed interface LostOutcome {
        record Ignored() implements LostOutcome {
        }

        record Continues() implements LostOutcome {
        }

        record Victory(GamePlayerId winner, Set<PlayerToken> connectedHumans, SlotId slotId, PlayerToken ownerToken)
                implements LostOutcome {
            public Victory {
                connectedHumans = Set.copyOf(connectedHumans);
            }
        }
    }

    public sealed interface DisconnectOutcome {
        record NoAction() implements DisconnectOutcome {
        }

        record OwnerLeft(Set<PlayerToken> remainingConnectedHumans, SlotId slotId, PlayerToken ownerToken)
                implements DisconnectOutcome {
            public OwnerLeft {
                remainingConnectedHumans = Set.copyOf(remainingConnectedHumans);
            }
        }

        record ParticipantLeft(
                GamePlayerId disconnectedGameToken,
                Optional<GamePlayerId> winner,
                Set<PlayerToken> remainingConnectedHumans,
                Optional<SlotId> slotToRelease,
                PlayerToken ownerToken
        ) implements DisconnectOutcome {
            public ParticipantLeft {
                remainingConnectedHumans = Set.copyOf(remainingConnectedHumans);
            }
        }
    }
}
