package fr.zepr.fb.infrastructure.adapter.out.websocket;

import io.micronaut.http.MediaType;
import io.micronaut.websocket.WebSocketSession;
import jakarta.inject.Singleton;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.Collection;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Singleton
public class WebSocketSessionRegistry {

    public static final String CHANNEL_ARENA = "arena";
    public static final String CHANNEL_GAME = "game";

    private static final Logger log = LoggerFactory.getLogger(WebSocketSessionRegistry.class);

    private final Map<String, WebSocketSession> arenaSessions = new ConcurrentHashMap<>();
    private final Map<String, WebSocketSession> gameSessions = new ConcurrentHashMap<>();

    public void register(String channel, WebSocketSession session) {
        mapFor(channel).put(session.getId(), session);
    }

    public void unregister(String channel, String sessionId) {
        mapFor(channel).remove(sessionId);
    }

    public Mono<Void> sendText(String channel, String sessionId, String payload) {
        WebSocketSession session = mapFor(channel).get(sessionId);
        if (session == null || !session.isOpen()) {
            return Mono.empty();
        }
        if (log.isDebugEnabled()) {
            log.debug("[{} id={}] Envoi >> {}", channel, sessionId, payload);
        }
        return Mono.defer(() -> Mono.from(session.send(payload, MediaType.TEXT_PLAIN_TYPE)))
                .then()
                .onErrorResume(error -> {
                    log.warn("[{} id={}] Echec de l'envoi WebSocket: {}", channel, sessionId, error.getMessage());
                    return Mono.empty();
                });
    }

    public Mono<Void> sendTextToMany(String channel, Collection<String> sessionIds, String payload) {
        if (sessionIds.isEmpty()) {
            return Mono.empty();
        }
        return Flux.fromIterable(sessionIds)
                .flatMap(sessionId -> sendText(channel, sessionId, payload))
                .then();
    }

    public Mono<Void> closeSessions(String channel, Collection<String> sessionIds) {
        if (sessionIds.isEmpty()) {
            return Mono.empty();
        }
        return Flux.fromIterable(sessionIds)
                .doOnNext(sessionId -> {
                    WebSocketSession session = mapFor(channel).get(sessionId);
                    if (session != null && session.isOpen()) {
                        try {
                            session.close();
                        } catch (Exception e) {
                            log.debug("[{} id={}] Erreur lors de la fermeture: {}",
                                    channel, sessionId, e.getMessage());
                        }
                    }
                })
                .then();
    }

    public void pingOpenSessions(String channel) {
        Map<String, WebSocketSession> sessions = mapFor(channel);
        if (sessions.isEmpty()) {
            return;
        }
        byte[] payload = new byte[0];
        for (WebSocketSession session : sessions.values()) {
            if (!session.isOpen()) {
                continue;
            }
            try {
                session.sendPingAsync(payload).whenComplete((ignored, error) -> {
                    if (error != null) {
                        log.debug("[{} id={}] Echec du ping WebSocket: {}",
                                channel, session.getId(), error.getMessage());
                    }
                });
            } catch (Exception e) {
                log.debug("[{} id={}] Erreur envoi ping WebSocket: {}",
                        channel, session.getId(), e.getMessage());
            }
        }
    }

    private Map<String, WebSocketSession> mapFor(String channel) {
        return switch (channel) {
            case CHANNEL_ARENA -> arenaSessions;
            case CHANNEL_GAME -> gameSessions;
            default -> throw new IllegalArgumentException("Unknown WebSocket channel: " + channel);
        };
    }
}
