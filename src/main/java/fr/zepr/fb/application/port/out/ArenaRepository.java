package fr.zepr.fb.application.port.out;

import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.Slot;
import fr.zepr.fb.domain.model.SlotId;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ArenaRepository {

    ArenaClientSession createSession(String transportSessionId, String defaultUsername);

    Optional<ArenaClientSession> findBySessionId(String transportSessionId);

    Optional<ArenaClientSession> findByPlayerToken(PlayerToken token);

    Optional<ArenaClientSession> removeBySessionId(String transportSessionId);

    Collection<String> activeRegisteredSessionIds();

    Optional<String> findSessionIdByPlayerToken(PlayerToken token);

    List<String> findSessionIdsByPlayerTokens(Collection<PlayerToken> tokens);

    int activeSessionCount();

    Optional<Slot> findSlot(SlotId slotId);

    List<Slot> allSlots();

    int occupiedSlotCount();
}
