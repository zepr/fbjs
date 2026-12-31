package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.SlotSnapshot;
import reactor.core.publisher.Mono;

import java.util.Collection;
import java.util.List;

public interface ArenaOutboundPort {

    Mono<Void> sendAck(String sessionId, ArenaCommand command, boolean success, String message);

    Mono<Void> sendSlotList(String sessionId, List<SlotSnapshot> slots);

    Mono<Void> broadcastSlotUpdate(Collection<String> sessionIds, SlotSnapshot slot);

    Mono<Void> sendStartAck(Collection<String> sessionIds);
}
