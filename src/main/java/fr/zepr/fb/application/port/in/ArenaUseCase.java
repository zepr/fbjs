package fr.zepr.fb.application.port.in;

import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.SlotId;
import reactor.core.publisher.Mono;

public interface ArenaUseCase {

    Mono<PlayerToken> openSession(String transportSessionId);

    Mono<Void> connect(String transportSessionId, String username);

    Mono<Void> authenticate(String transportSessionId, String username);

    Mono<Void> requestSlotList(String transportSessionId);

    Mono<Void> ownSlot(String transportSessionId, String rawSlotIndex);

    Mono<Void> configureSlot(String transportSessionId, String title, String color, boolean chain, boolean robot);

    Mono<Void> joinSlot(String transportSessionId, String rawSlotIndex);

    Mono<Void> dismissSlot(String transportSessionId);

    Mono<Void> startGame(String transportSessionId);

    Mono<Void> releaseSlotAfterGame(SlotId slotId, PlayerToken ownerToken);

    Mono<Void> closeSession(String transportSessionId);

    ArenaMetrics metrics();

    record ArenaMetrics(int activeSessions, int occupiedSlots, int totalSlots) {
    }
}
