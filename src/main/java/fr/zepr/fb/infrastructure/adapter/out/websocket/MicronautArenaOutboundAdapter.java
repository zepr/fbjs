package fr.zepr.fb.infrastructure.adapter.out.websocket;

import fr.zepr.fb.application.port.out.ArenaCommand;
import fr.zepr.fb.application.port.out.ArenaOutboundPort;
import fr.zepr.fb.domain.model.SlotSnapshot;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaAckDto;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaListResponseDto;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaUpdateResponseDto;
import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.SlotDataDto;
import io.micronaut.json.JsonMapper;
import jakarta.inject.Singleton;
import reactor.core.publisher.Mono;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Collection;
import java.util.List;

import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_ARENA;

@Singleton
public class MicronautArenaOutboundAdapter implements ArenaOutboundPort {

    private final WebSocketSessionRegistry registry;
    private final JsonMapper jsonMapper;

    public MicronautArenaOutboundAdapter(WebSocketSessionRegistry registry, JsonMapper jsonMapper) {
        this.registry = registry;
        this.jsonMapper = jsonMapper;
    }

    @Override
    public Mono<Void> sendAck(String sessionId, ArenaCommand command, boolean success, String message) {
        String json = toJson(new ArenaAckDto(command.name(), success, message));
        return registry.sendText(CHANNEL_ARENA, sessionId, json);
    }

    @Override
    public Mono<Void> sendSlotList(String sessionId, List<SlotSnapshot> slots) {
        List<SlotDataDto> dtos = slots.stream().map(SlotDataDto::fromDomain).toList();
        String json = toJson(ArenaListResponseDto.of(dtos));
        return registry.sendText(CHANNEL_ARENA, sessionId, json);
    }

    @Override
    public Mono<Void> broadcastSlotUpdate(Collection<String> sessionIds, SlotSnapshot slot) {
        String json = toJson(ArenaUpdateResponseDto.of(SlotDataDto.fromDomain(slot)));
        return registry.sendTextToMany(CHANNEL_ARENA, sessionIds, json);
    }

    @Override
    public Mono<Void> sendStartAck(Collection<String> sessionIds) {
        String json = toJson(new ArenaAckDto(ArenaCommand.start.name(), true, null));
        return registry.sendTextToMany(CHANNEL_ARENA, sessionIds, json);
    }

    private String toJson(Object value) {
        try {
            return jsonMapper.writeValueAsString(value);
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to serialize Arena message", e);
        }
    }
}
