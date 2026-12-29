package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.GameId;
import fr.zepr.fb.domain.model.PlayerToken;

import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

public final class GameSessionBinding {

    private final String transportSessionId;
    private final AtomicReference<PlayerToken> playerToken = new AtomicReference<>();
    private final AtomicReference<GameId> gameId = new AtomicReference<>();
    private final AtomicBoolean closed = new AtomicBoolean(false);

    public GameSessionBinding(String transportSessionId) {
        this.transportSessionId = Objects.requireNonNull(transportSessionId, "transportSessionId must not be null");
    }

    public String transportSessionId() {
        return transportSessionId;
    }

    public void bind(PlayerToken token, GameId id) {
        playerToken.set(Objects.requireNonNull(token, "token must not be null"));
        gameId.set(Objects.requireNonNull(id, "id must not be null"));
    }

    public Optional<PlayerToken> playerToken() {
        return Optional.ofNullable(playerToken.get());
    }

    public Optional<GameId> gameId() {
        return Optional.ofNullable(gameId.get());
    }

    public boolean markClosedOnce() {
        return closed.compareAndSet(false, true);
    }
}
