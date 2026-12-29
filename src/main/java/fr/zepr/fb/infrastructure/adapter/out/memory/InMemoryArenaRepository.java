package fr.zepr.fb.infrastructure.adapter.out.memory;

import fr.zepr.fb.application.port.out.ArenaClientSession;
import fr.zepr.fb.application.port.out.ArenaRepository;
import fr.zepr.fb.domain.model.PlayerToken;
import fr.zepr.fb.domain.model.Slot;
import fr.zepr.fb.domain.model.SlotId;
import fr.zepr.fb.infrastructure.config.FbjsProperties;
import jakarta.inject.Singleton;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Singleton
public class InMemoryArenaRepository implements ArenaRepository {

    private final List<Slot> slots;
    private final Map<String, ArenaClientSession> sessionsById = new ConcurrentHashMap<>();
    private final Map<PlayerToken, ArenaClientSession> sessionsByToken = new ConcurrentHashMap<>();

    public InMemoryArenaRepository(FbjsProperties properties) {
        int nbSlots = properties.getNbSlots();
        int maxPlayers = properties.getMaxPlayersPerSlot();
        List<Slot> initialized = new ArrayList<>(nbSlots);
        for (int i = 0; i < nbSlots; i++) {
            initialized.add(new Slot(new SlotId(i), maxPlayers));
        }
        this.slots = List.copyOf(initialized);
    }

    @Override
    public ArenaClientSession createSession(String transportSessionId, String defaultUsername) {
        PlayerToken token = PlayerToken.random();
        ArenaClientSession session = new ArenaClientSession(transportSessionId, token, defaultUsername);
        sessionsById.put(transportSessionId, session);
        sessionsByToken.put(token, session);
        return session;
    }

    @Override
    public Optional<ArenaClientSession> findBySessionId(String transportSessionId) {
        return Optional.ofNullable(sessionsById.get(transportSessionId));
    }

    @Override
    public Optional<ArenaClientSession> findByPlayerToken(PlayerToken token) {
        return Optional.ofNullable(sessionsByToken.get(token));
    }

    @Override
    public Optional<ArenaClientSession> removeBySessionId(String transportSessionId) {
        ArenaClientSession removed = sessionsById.remove(transportSessionId);
        if (removed != null) {
            sessionsByToken.remove(removed.playerToken(), removed);
        }
        return Optional.ofNullable(removed);
    }

    @Override
    public Collection<String> activeRegisteredSessionIds() {
        List<String> active = new ArrayList<>(sessionsById.size());
        for (ArenaClientSession session : sessionsById.values()) {
            session.lock().lock();
            try {
                if (session.isRegistered() && !session.isClosed()) {
                    active.add(session.transportSessionId());
                }
            } finally {
                session.lock().unlock();
            }
        }
        return active;
    }

    @Override
    public Optional<String> findSessionIdByPlayerToken(PlayerToken token) {
        ArenaClientSession session = sessionsByToken.get(token);
        if (session == null) {
            return Optional.empty();
        }
        session.lock().lock();
        try {
            return session.isClosed() ? Optional.empty() : Optional.of(session.transportSessionId());
        } finally {
            session.lock().unlock();
        }
    }

    @Override
    public List<String> findSessionIdsByPlayerTokens(Collection<PlayerToken> tokens) {
        List<String> ids = new ArrayList<>(tokens.size());
        for (PlayerToken token : tokens) {
            findSessionIdByPlayerToken(token).ifPresent(ids::add);
        }
        return ids;
    }

    @Override
    public int activeSessionCount() {
        return sessionsById.size();
    }

    @Override
    public Optional<Slot> findSlot(SlotId slotId) {
        int index = slotId.value();
        if (index < 0 || index >= slots.size()) {
            return Optional.empty();
        }
        return Optional.of(slots.get(index));
    }

    @Override
    public List<Slot> allSlots() {
        return slots;
    }

    @Override
    public int occupiedSlotCount() {
        int count = 0;
        for (Slot slot : slots) {
            if (slot.isOccupied()) {
                count++;
            }
        }
        return count;
    }
}
