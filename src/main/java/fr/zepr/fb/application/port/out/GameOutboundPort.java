package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GamePlayerId;
import reactor.core.publisher.Mono;

import java.util.Collection;

public interface GameOutboundPort {

    Mono<Void> sendConfig(String sessionId, Game.GameConfigView config);

    Mono<Void> sendStart(Collection<String> sessionIds);

    Mono<Void> sendVictory(Collection<String> sessionIds, GamePlayerId winner);

    Mono<Void> sendDisconnected(Collection<String> sessionIds, GamePlayerId disconnectedPlayer);

    Mono<Void> relayRawPayload(Collection<String> sessionIds, String rawPayload);

    Mono<Void> closeSessions(Collection<String> sessionIds);
}
