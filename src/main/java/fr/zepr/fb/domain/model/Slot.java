package fr.zepr.fb.domain.model;

import fr.zepr.fb.domain.model.DomainException.ErrorCode;
import fr.zepr.fb.domain.model.GameSetupBlueprint.HumanEntry;
import fr.zepr.fb.domain.service.RobotSelector;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantReadWriteLock;

public final class Slot {

    public static final int DEFAULT_MAX_PLAYERS = 5;

    private final SlotId id;
    private final int maxPlayers;
    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();

    private SlotState state = SlotState.empty;
    private String title;
    private SlotColor color;
    private boolean chainReaction;
    private PlayerToken owner;
    private String robotName;
    private final LinkedHashMap<PlayerToken, String> members = new LinkedHashMap<>();

    public Slot(SlotId id) {
        this(id, DEFAULT_MAX_PLAYERS);
    }

    public Slot(SlotId id, int maxPlayers) {
        this.id = Objects.requireNonNull(id, "id must not be null");
        if (maxPlayers < 2) {
            throw new IllegalArgumentException("maxPlayers must be >= 2, got: " + maxPlayers);
        }
        this.maxPlayers = maxPlayers;
    }

    public SlotId id() {
        return id;
    }

    public SlotSnapshot snapshot() {
        lock.readLock().lock();
        try {
            return snapshotUnlocked();
        } finally {
            lock.readLock().unlock();
        }
    }

    public boolean isOccupied() {
        lock.readLock().lock();
        try {
            return state != SlotState.empty;
        } finally {
            lock.readLock().unlock();
        }
    }

    public SlotSnapshot takeOwnership(PlayerToken ownerToken, String ownerName) {
        Objects.requireNonNull(ownerToken, "ownerToken must not be null");
        Objects.requireNonNull(ownerName, "ownerName must not be null");

        lock.writeLock().lock();
        try {
            if (state != SlotState.empty) {
                throw new DomainException(ErrorCode.SLOT_NOT_EMPTY, "Already taken");
            }
            state = SlotState.config;
            owner = ownerToken;
            members.put(ownerToken, ownerName);
            return snapshotUnlocked();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public SlotSnapshot configure(PlayerToken requester, SlotConfiguration config, RobotSelector robotSelector) {
        Objects.requireNonNull(requester, "requester must not be null");
        Objects.requireNonNull(config, "config must not be null");
        Objects.requireNonNull(robotSelector, "robotSelector must not be null");

        lock.writeLock().lock();
        try {
            if (!requester.equals(owner)) {
                throw new DomainException(ErrorCode.NOT_OWNER, "Not owner");
            }
            if (state == SlotState.run) {
                throw new DomainException(ErrorCode.SLOT_RUNNING, "Can't configure a running game");
            }
            if (state == SlotState.empty) {
                throw new DomainException(ErrorCode.INVALID_STATE, "Slot is not configured");
            }

            if (config.withRobot()) {
                if (robotName == null) {
                    if (members.size() >= maxPlayers) {
                        throw new DomainException(ErrorCode.SLOT_FULL, "Full slot");
                    }
                    robotName = robotSelector.pickRandom();
                }
            } else {
                robotName = null;
            }

            title = config.title();
            color = config.color();
            chainReaction = config.chainReaction();
            state = totalPlayersUnlocked() >= maxPlayers ? SlotState.full : SlotState.join;

            return snapshotUnlocked();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public SlotSnapshot join(PlayerToken playerToken, String playerName) {
        Objects.requireNonNull(playerToken, "playerToken must not be null");
        Objects.requireNonNull(playerName, "playerName must not be null");

        lock.writeLock().lock();
        try {
            if (members.containsKey(playerToken)) {
                throw new DomainException(ErrorCode.ALREADY_IN_SLOT, "Already in slot");
            }
            if (state == SlotState.empty || state == SlotState.config) {
                throw new DomainException(ErrorCode.SLOT_NOT_JOINABLE, "Can't join undefined slot");
            }
            if (state == SlotState.full) {
                throw new DomainException(ErrorCode.SLOT_FULL, "Full slot");
            }
            if (state == SlotState.run) {
                throw new DomainException(ErrorCode.SLOT_RUNNING, "Can't join a running game");
            }

            members.put(playerToken, playerName);
            if (totalPlayersUnlocked() >= maxPlayers) {
                state = SlotState.full;
            }
            return snapshotUnlocked();
        } finally {
            lock.writeLock().unlock();
        }
    }

    public DismissResult dismiss(PlayerToken requester, boolean force) {
        Objects.requireNonNull(requester, "requester must not be null");

        lock.writeLock().lock();
        try {
            if (!members.containsKey(requester)) {
                throw new DomainException(ErrorCode.NOT_IN_SLOT, "Not in slot");
            }
            if (state == SlotState.run && !force) {
                throw new DomainException(ErrorCode.SLOT_RUNNING, "Can't leave running game");
            }

            if (requester.equals(owner)) {
                List<PlayerToken> evicted = List.copyOf(members.keySet());
                resetUnlocked();
                return new DismissResult(snapshotUnlocked(), evicted);
            }

            members.remove(requester);
            if (state == SlotState.full && totalPlayersUnlocked() < maxPlayers) {
                state = SlotState.join;
            }
            return new DismissResult(snapshotUnlocked(), List.of(requester));
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Optional<DismissResult> forceResetIfOwnedBy(PlayerToken expectedOwner) {
        Objects.requireNonNull(expectedOwner, "expectedOwner must not be null");

        lock.writeLock().lock();
        try {
            if (!expectedOwner.equals(owner)) {
                return Optional.empty();
            }
            List<PlayerToken> evicted = List.copyOf(members.keySet());
            resetUnlocked();
            return Optional.of(new DismissResult(snapshotUnlocked(), evicted));
        } finally {
            lock.writeLock().unlock();
        }
    }

    public StartResult start(PlayerToken requester) {
        Objects.requireNonNull(requester, "requester must not be null");

        lock.writeLock().lock();
        try {
            if (!requester.equals(owner)) {
                throw new DomainException(ErrorCode.NOT_OWNER, "Not owner");
            }
            if (state != SlotState.join && state != SlotState.full) {
                throw new DomainException(ErrorCode.INVALID_STATE, "Invalid state");
            }
            if (totalPlayersUnlocked() < 2) {
                throw new DomainException(ErrorCode.NOT_ENOUGH_PLAYERS, "Not enough players");
            }

            state = SlotState.run;
            List<HumanEntry> humans = new ArrayList<>(members.size());
            for (Map.Entry<PlayerToken, String> entry : members.entrySet()) {
                humans.add(new HumanEntry(entry.getKey(), entry.getValue()));
            }
            GameSetupBlueprint blueprint = new GameSetupBlueprint(
                    id,
                    title,
                    chainReaction,
                    owner,
                    humans,
                    robotName
            );
            return new StartResult(snapshotUnlocked(), blueprint);
        } finally {
            lock.writeLock().unlock();
        }
    }

    public Optional<SlotSnapshot> updatePlayerName(PlayerToken playerToken, String newName) {
        Objects.requireNonNull(playerToken, "playerToken must not be null");
        Objects.requireNonNull(newName, "newName must not be null");

        lock.writeLock().lock();
        try {
            if (!members.containsKey(playerToken)) {
                return Optional.empty();
            }
            members.put(playerToken, newName);
            return Optional.of(snapshotUnlocked());
        } finally {
            lock.writeLock().unlock();
        }
    }

    private int totalPlayersUnlocked() {
        return members.size() + (robotName != null ? 1 : 0);
    }

    private void resetUnlocked() {
        state = SlotState.empty;
        title = null;
        color = null;
        chainReaction = false;
        owner = null;
        robotName = null;
        members.clear();
    }

    private SlotSnapshot snapshotUnlocked() {
        SlotColor visibleColor = switch (state) {
            case join, full, run -> color;
            case empty, config -> null;
        };

        List<String> players = new ArrayList<>(totalPlayersUnlocked());
        players.addAll(members.values());
        if (robotName != null) {
            int insertIndex = Math.min(1, players.size());
            players.add(insertIndex, robotName);
        }

        return new SlotSnapshot(id.value(), state, title, visibleColor, players);
    }

    public record DismissResult(SlotSnapshot snapshot, List<PlayerToken> evictedPlayers) {
        public DismissResult {
            evictedPlayers = List.copyOf(evictedPlayers);
        }
    }

    public record StartResult(SlotSnapshot snapshot, GameSetupBlueprint blueprint) {
    }
}
