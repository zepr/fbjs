package fr.zepr.fb.infrastructure.adapter.in.websocket;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaRequestDto;
import fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry;
import io.micronaut.json.JsonMapper;
import io.micronaut.websocket.CloseReason;
import io.micronaut.websocket.WebSocketSession;
import io.micronaut.websocket.annotation.OnClose;
import io.micronaut.websocket.annotation.OnError;
import io.micronaut.websocket.annotation.OnMessage;
import io.micronaut.websocket.annotation.OnOpen;
import io.micronaut.websocket.annotation.ServerWebSocket;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;

import java.io.IOException;

import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_ARENA;

@ServerWebSocket("/fb/multi/websocket/arena")
public class ArenaWebSocketEndpoint {

    private static final Logger log = LoggerFactory.getLogger(ArenaWebSocketEndpoint.class);

    private final ArenaUseCase arenaUseCase;
    private final WebSocketSessionRegistry registry;
    private final JsonMapper jsonMapper;

    public ArenaWebSocketEndpoint(
            ArenaUseCase arenaUseCase,
            WebSocketSessionRegistry registry,
            JsonMapper jsonMapper
    ) {
        this.arenaUseCase = arenaUseCase;
        this.registry = registry;
        this.jsonMapper = jsonMapper;
    }

    @OnOpen
    public Mono<Void> onOpen(WebSocketSession session) {
        registry.register(CHANNEL_ARENA, session);
        return arenaUseCase.openSession(session.getId()).then();
    }

    @OnMessage
    public Mono<Void> onMessage(String message, WebSocketSession session) {
        String sessionId = session.getId();
        log.debug("[aid={}] Message >> {}", sessionId, message);

        ArenaRequestDto request;
        try {
            request = jsonMapper.readValue(message, ArenaRequestDto.class);
        } catch (IOException e) {
            log.warn("[aid={}] JSON Arena invalide: {}", sessionId, e.getMessage());
            return Mono.empty();
        }

        if (request == null || request.cmd() == null) {
            log.warn("[aid={}] Commande Arena manquante", sessionId);
            return Mono.empty();
        }

        return switch (request.cmd()) {
            case "connect" -> arenaUseCase.connect(sessionId, request.name());
            case "auth" -> arenaUseCase.authenticate(sessionId, request.name());
            case "list" -> arenaUseCase.requestSlotList(sessionId);
            case "own" -> arenaUseCase.ownSlot(sessionId, request.idx());
            case "set" -> arenaUseCase.configureSlot(
                    sessionId,
                    request.title(),
                    request.color(),
                    request.isChainEnabled(),
                    request.isRobotEnabled()
            );
            case "join" -> arenaUseCase.joinSlot(sessionId, request.idx());
            case "dismiss" -> arenaUseCase.dismissSlot(sessionId);
            case "start" -> arenaUseCase.startGame(sessionId);
            default -> {
                log.warn("[aid={}] Commande Arena invalide [{}]", sessionId, request.cmd());
                yield Mono.empty();
            }
        };
    }

    @OnClose
    public Mono<Void> onClose(WebSocketSession session, CloseReason reason) {
        String sessionId = session.getId();
        log.debug("[aid={}] Deconnexion Arena ({})", sessionId, reason != null ? reason.getReason() : "");
        registry.unregister(CHANNEL_ARENA, sessionId);
        return arenaUseCase.closeSession(sessionId);
    }

    @OnError
    public Mono<Void> onError(WebSocketSession session, Throwable error) {
        String sessionId = session.getId();
        log.error("[aid={}] Erreur transport Arena", sessionId, error);
        registry.unregister(CHANNEL_ARENA, sessionId);
        if (session.isOpen()) {
            try {
                session.close();
            } catch (Exception closeError) {
                log.debug("[aid={}] Erreur fermeture WebSocket Arena", sessionId, closeError);
            }
        }
        return arenaUseCase.closeSession(sessionId);
    }
}
