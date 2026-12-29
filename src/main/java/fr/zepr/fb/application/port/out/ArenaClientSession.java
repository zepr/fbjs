package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.SlotId;

import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantLock;

public final class ArenaClientSession {

    private final String transportSessionId;
    private final PlayerToken playerToken;
    private final ReentrantLock lock = new ReentrantLock();

    private String playerName;
    private SlotId currentSlot;
    private boolean registered;
    private boolean closed;

    public ArenaClientSession(String transportSessionId, PlayerToken playerToken, String initialName) {
        this.transportSessionId = Objects.requireNonNull(transportSessionId, "transportSessionId must not be null");
        this.playerToken = Objects.requireNonNull(playerToken, "playerToken must not be null");
        this.playerName = Objects.requireNonNull(initialName, "initialName must not be null");
    }

    public String transportSessionId() {
        return transportSessionId;
    }

    public PlayerToken playerToken() {
        return playerToken;
    }

    public ReentrantLock lock() {
        return lock;
    }

    public String playerName() {
        return playerName;
    }

    public void setPlayerName(String playerName) {
        this.playerName = Objects.requireNonNull(playerName, "playerName must not be null");
    }

    public Optional<SlotId> currentSlot() {
        return Optional.ofNullable(currentSlot);
    }

    public void setCurrentSlot(SlotId currentSlot) {
        this.currentSlot = currentSlot;
    }

    public void clearSlotIfEquals(SlotId expectedSlotId) {
        lock.lock();
        try {
            if (expectedSlotId.equals(this.currentSlot)) {
                this.currentSlot = null;
            }
        } finally {
            lock.unlock();
        }
    }

    public boolean isRegistered() {
        return registered;
    }

    public void markRegistered() {
        this.registered = true;
    }

    public boolean isClosed() {
        return closed;
    }

    public void markClosed() {
        this.closed = true;
    }
}
