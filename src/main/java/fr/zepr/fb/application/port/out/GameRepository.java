package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GameId;
import fr.zepr.fb.domain.model.PlayerToken;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface GameRepository {

    GameSessionBinding createSessionBinding(String transportSessionId);

    Optional<GameSessionBinding> findBindingBySessionId(String transportSessionId);

    Optional<GameSessionBinding> removeBindingBySessionId(String transportSessionId);

    void registerGame(Game game);

    Optional<Game> findGameById(GameId gameId);

    Optional<Game> findGameByPlayerToken(PlayerToken token);

    void bindPlayerSession(GameId gameId, PlayerToken token, String transportSessionId);

    List<String> findSessionIds(Collection<PlayerToken> playerTokens);

    void removeGame(Game game);

    int runningGameCount();

    int activeSessionCount();
}
