package fr.zepr.fb.infrastructure.adapter.in.websocket;

import fr.zepr.fb.application.port.in.GameUseCase;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.GameRequestDto;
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

import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_GAME;

@ServerWebSocket("/fb/multi/websocket/game")
public class GameWebSocketEndpoint {

    private static final String SERVER_COMMAND = "srv::";
    private static final Logger log = LoggerFactory.getLogger(GameWebSocketEndpoint.class);

    private final GameUseCase gameUseCase;
    private final WebSocketSessionRegistry registry;
    private final JsonMapper jsonMapper;

    public GameWebSocketEndpoint(
            GameUseCase gameUseCase,
            WebSocketSessionRegistry registry,
            JsonMapper jsonMapper
    ) {
        this.gameUseCase = gameUseCase;
        this.registry = registry;
        this.jsonMapper = jsonMapper;
    }

    @OnOpen
    public Mono<Void> onOpen(WebSocketSession session) {
        registry.register(CHANNEL_GAME, session);
        return gameUseCase.openSession(session.getId());
    }

    @OnMessage
    public Mono<Void> onMessage(String message, WebSocketSession session) {
        String sessionId = session.getId();
        log.debug("[gid={}] Message >> {}", sessionId, message);

        if (message == null || message.isBlank()) {
            return Mono.empty();
        }

        if (message.contains(SERVER_COMMAND)) {
            GameRequestDto request = tryParseServerRequest(message, sessionId);
            if (request != null && SERVER_COMMAND.equals(request.type())) {
                return handleServerCommand(sessionId, request);
            }
        }

        return gameUseCase.relayPeerPayload(sessionId, message);
    }

    @OnClose
    public Mono<Void> onClose(WebSocketSession session, CloseReason reason) {
        String sessionId = session.getId();
        log.debug("[gid={}] Deconnexion Game ({})", sessionId, reason != null ? reason.getReason() : "");
        registry.unregister(CHANNEL_GAME, sessionId);
        return gameUseCase.closeSession(sessionId);
    }

    @OnError
    public Mono<Void> onError(WebSocketSession session, Throwable error) {
        String sessionId = session.getId();
        log.error("[gid={}] Erreur transport Game", sessionId, error);
        registry.unregister(CHANNEL_GAME, sessionId);
        if (session.isOpen()) {
            try {
                session.close();
            } catch (Exception closeError) {
                log.debug("[gid={}] Erreur fermeture WebSocket Game", sessionId, closeError);
            }
        }
        return gameUseCase.closeSession(sessionId);
    }

    private GameRequestDto tryParseServerRequest(String payload, String sessionId) {
        try {
            return jsonMapper.readValue(payload, GameRequestDto.class);
        } catch (IOException e) {
            log.warn("[gid={}] JSON commande serveur Game invalide: {}", sessionId, e.getMessage());
            return null;
        }
    }

    private Mono<Void> handleServerCommand(String sessionId, GameRequestDto request) {
        if (request.cmd() == null) {
            log.warn("[gid={}] Commande serveur Game manquante", sessionId);
            return Mono.empty();
        }
        return switch (request.cmd()) {
            case "connect" -> gameUseCase.connectPlayer(sessionId, request.token());
            case "lost" -> gameUseCase.reportLost(sessionId, request.token());
            default -> {
                log.warn("[gid={}] Commande serveur Game invalide [{}]", sessionId, request.cmd());
                yield Mono.empty();
            }
        };
    }
}
