package fr.zepr.fb.application.port.in;

import reactor.core.publisher.Mono;

public interface GameUseCase {

    Mono<Void> openSession(String transportSessionId);

    Mono<Void> connectPlayer(String transportSessionId, String rawArenaToken);

    Mono<Void> reportLost(String transportSessionId, String rawGameToken);

    Mono<Void> relayPeerPayload(String transportSessionId, String rawPayload);

    Mono<Void> closeSession(String transportSessionId);

    GameMetrics metrics();

    record GameMetrics(int runningGames, int activeSessions) {
    }
}
