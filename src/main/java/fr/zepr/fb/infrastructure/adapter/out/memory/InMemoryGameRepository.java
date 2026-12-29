package fr.zepr.fb.infrastructure.adapter.out.memory;

import fr.zepr.fb.application.port.out.GameRepository;
import fr.zepr.fb.application.port.out.GameSessionBinding;
import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GameId;
import fr.zepr.fb.domain.model.GameParticipant;
import fr.zepr.fb.domain.model.PlayerToken;
import jakarta.inject.Singleton;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Singleton
public class InMemoryGameRepository implements GameRepository {

    private final Map<String, GameSessionBinding> bindingsBySessionId = new ConcurrentHashMap<>();
    private final Map<GameId, Game> gamesById = new ConcurrentHashMap<>();
    private final Map<PlayerToken, GameId> gameIdByPlayerToken = new ConcurrentHashMap<>();
    private final Map<PlayerToken, String> sessionIdByPlayerToken = new ConcurrentHashMap<>();

    @Override
    public GameSessionBinding createSessionBinding(String transportSessionId) {
        GameSessionBinding binding = new GameSessionBinding(transportSessionId);
        bindingsBySessionId.put(transportSessionId, binding);
        return binding;
    }

    @Override
    public Optional<GameSessionBinding> findBindingBySessionId(String transportSessionId) {
        return Optional.ofNullable(bindingsBySessionId.get(transportSessionId));
    }

    @Override
    public Optional<GameSessionBinding> removeBindingBySessionId(String transportSessionId) {
        return Optional.ofNullable(bindingsBySessionId.remove(transportSessionId));
    }

    @Override
    public void registerGame(Game game) {
        gamesById.put(game.id(), game);
        for (GameParticipant participant : game.participants()) {
            if (!participant.cpu()) {
                gameIdByPlayerToken.put(participant.arenaToken(), game.id());
            }
        }
    }

    @Override
    public Optional<Game> findGameById(GameId gameId) {
        return Optional.ofNullable(gamesById.get(gameId));
    }

    @Override
    public Optional<Game> findGameByPlayerToken(PlayerToken token) {
        GameId gameId = gameIdByPlayerToken.get(token);
        if (gameId == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(gamesById.get(gameId));
    }

    @Override
    public void bindPlayerSession(GameId gameId, PlayerToken token, String transportSessionId) {
        sessionIdByPlayerToken.put(token, transportSessionId);
    }

    @Override
    public List<String> findSessionIds(Collection<PlayerToken> playerTokens) {
        List<String> sessionIds = new ArrayList<>(playerTokens.size());
        for (PlayerToken token : playerTokens) {
            String sessionId = sessionIdByPlayerToken.get(token);
            if (sessionId != null) {
                sessionIds.add(sessionId);
            }
        }
        return sessionIds;
    }

    @Override
    public void removeGame(Game game) {
        gamesById.remove(game.id(), game);
        for (GameParticipant participant : game.participants()) {
            if (!participant.cpu()) {
                PlayerToken token = participant.arenaToken();
                // Conditional removal avoids clearing mappings if a player already joined a new game
                boolean removed = gameIdByPlayerToken.remove(token, game.id());
                if (removed) {
                    sessionIdByPlayerToken.remove(token);
                }
            }
        }
    }

    @Override
    public int runningGameCount() {
        return gamesById.size();
    }

    @Override
    public int activeSessionCount() {
        return bindingsBySessionId.size();
    }
}
