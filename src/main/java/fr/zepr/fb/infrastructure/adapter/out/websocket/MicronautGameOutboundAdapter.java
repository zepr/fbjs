package fr.zepr.fb.infrastructure.adapter.out.websocket;

import fr.zepr.fb.application.port.out.GameOutboundPort;
import fr.zepr.fb.domain.model.Game;
import fr.zepr.fb.domain.model.GamePlayerId;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.GameConfigResponseDto;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.GameStartResponseDto;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.GameTokenResponseDto;
import io.micronaut.json.JsonMapper;
import jakarta.inject.Singleton;
import reactor.core.publisher.Mono;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Collection;

import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_GAME;

@Singleton
public class MicronautGameOutboundAdapter implements GameOutboundPort {

    private final WebSocketSessionRegistry registry;
    private final JsonMapper jsonMapper;

    public MicronautGameOutboundAdapter(WebSocketSessionRegistry registry, JsonMapper jsonMapper) {
        this.registry = registry;
        this.jsonMapper = jsonMapper;
    }

    @Override
    public Mono<Void> sendConfig(String sessionId, Game.GameConfigView config) {
        String json = toJson(GameConfigResponseDto.fromDomain(config));
        return registry.sendText(CHANNEL_GAME, sessionId, json);
    }

    @Override
    public Mono<Void> sendStart(Collection<String> sessionIds) {
        String json = toJson(GameStartResponseDto.INSTANCE);
        return registry.sendTextToMany(CHANNEL_GAME, sessionIds, json);
    }

    @Override
    public Mono<Void> sendVictory(Collection<String> sessionIds, GamePlayerId winner) {
        String json = toJson(GameTokenResponseDto.victory(winner.value()));
        return registry.sendTextToMany(CHANNEL_GAME, sessionIds, json);
    }

    @Override
    public Mono<Void> sendDisconnected(Collection<String> sessionIds, GamePlayerId disconnectedPlayer) {
        String json = toJson(GameTokenResponseDto.disconnected(disconnectedPlayer.value()));
        return registry.sendTextToMany(CHANNEL_GAME, sessionIds, json);
    }

    @Override
    public Mono<Void> relayRawPayload(Collection<String> sessionIds, String rawPayload) {
        return registry.sendTextToMany(CHANNEL_GAME, sessionIds, rawPayload);
    }

    @Override
    public Mono<Void> closeSessions(Collection<String> sessionIds) {
        return registry.closeSessions(CHANNEL_GAME, sessionIds);
    }

    private String toJson(Object value) {
        try {
            return jsonMapper.writeValueAsString(value);
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to serialize Game message", e);
        }
    }
}
