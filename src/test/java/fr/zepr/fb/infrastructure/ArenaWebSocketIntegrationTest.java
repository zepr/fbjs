package fr.zepr.fb.infrastructure;

import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaAckDto;
import fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry;
import io.micronaut.http.uri.UriBuilder;
import io.micronaut.json.JsonMapper;
import io.micronaut.runtime.server.EmbeddedServer;
import io.micronaut.test.extensions.junit5.annotation.MicronautTest;
import io.micronaut.websocket.WebSocketClient;
import jakarta.inject.Inject;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;

@MicronautTest
class ArenaWebSocketIntegrationTest {

    @Inject
    EmbeddedServer server;

    @Inject
    WebSocketClient webSocketClient;

    @Inject
    JsonMapper jsonMapper;

    @Inject
    WebSocketSessionRegistry sessionRegistry;

    @Test
    void keepAlivePingDoesNotBreakOpenArenaSession() throws Exception {
        URI arenaUri = UriBuilder.of(server.getURI())
                .scheme("ws")
                .path("/fb/multi/websocket/arena")
                .build();

        try (TestWebSocketClient client = Mono.from(
                webSocketClient.connect(TestWebSocketClient.class, arenaUri)
        ).block()) {
            assertThat(client).isNotNull();
            client.awaitOpen();

            client.sendText("{\"cmd\":\"connect\",\"name\":\"KeepAlive\"}");
            ArenaAckDto connectAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(connectAck.success()).isTrue();

            sessionRegistry.pingOpenSessions(WebSocketSessionRegistry.CHANNEL_ARENA);
            Thread.sleep(150);

            client.sendText("{\"cmd\":\"list\"}");
            String listMsg = client.nextMessage();
            assertThat(listMsg).contains("\"cmd\":\"list\"");
        }
    }

    @Test
    void supportsFullArenaLobbyFlowAndRejectsInvalidCommands() throws Exception {
        URI arenaUri = UriBuilder.of(server.getURI())
                .scheme("ws")
                .path("/fb/multi/websocket/arena")
                .build();

        try (TestWebSocketClient client = Mono.from(
                webSocketClient.connect(TestWebSocketClient.class, arenaUri)
        ).block()) {
            assertThat(client).isNotNull();
            client.awaitOpen();

            // Connect
            client.sendText("{\"cmd\":\"connect\",\"name\":\"Test\"}");
            ArenaAckDto connectAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(connectAck.cmd()).isEqualTo("connect");
            assertThat(connectAck.success()).isTrue();
            assertThat(connectAck.message()).isNotBlank();

            // Malformed JSON must not break the session
            client.sendText("{not-json");

            // Auth without password works (fbjs-client payload)
            client.sendText("{\"cmd\":\"auth\",\"name\":\"Tester\",\"anon\":true}");
            ArenaAckDto authAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(authAck.cmd()).isEqualTo("auth");
            assertThat(authAck.success()).isTrue();
            assertThat(authAck.message()).isNull();

            // Configure before owning must fail
            client.sendText("{\"cmd\":\"set\",\"title\":\"Partie\",\"color\":\"green\",\"chain\":true,\"robot\":true}");
            ArenaAckDto failSet = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(failSet.cmd()).isEqualTo("set");
            assertThat(failSet.success()).isFalse();

            // Own slot 1 then immediately dismiss from config state
            client.sendText("{\"cmd\":\"own\",\"idx\":\"1\"}");
            ArenaAckDto ownConfigAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(ownConfigAck.cmd()).isEqualTo("own");
            assertThat(ownConfigAck.success()).isTrue();
            assertThat(client.nextMessage())
                    .contains("\"cmd\":\"update\"")
                    .contains("\"id\":1")
                    .contains("\"state\":\"config\"")
                    .contains("\"players\":[\"Tester\"]");

            client.sendText("{\"cmd\":\"dismiss\"}");
            ArenaAckDto dismissConfigAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(dismissConfigAck.cmd()).isEqualTo("dismiss");
            assertThat(dismissConfigAck.success()).isTrue();
            assertThat(client.nextMessage())
                    .contains("\"cmd\":\"update\"")
                    .contains("\"id\":1")
                    .contains("\"state\":\"empty\"")
                    .contains("\"players\":[]")
                    .doesNotContain("\"Tester\"");

            // Own slot 0 (ACK + UPDATE)
            client.sendText("{\"cmd\":\"own\",\"idx\":\"0\"}");
            ArenaAckDto ownAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(ownAck.cmd()).isEqualTo("own");
            assertThat(ownAck.success()).isTrue();

            String configUpdate = client.nextMessage();
            assertThat(configUpdate)
                    .contains("\"cmd\":\"update\"")
                    .contains("\"state\":\"config\"")
                    .contains("\"Tester\"")
                    .doesNotContain("\"color\"");

            // Configure slot 0 (ACK + UPDATE)
            client.sendText("{\"cmd\":\"set\",\"title\":\"Partie de test\",\"color\":\"green\",\"chain\":true,\"robot\":true}");
            ArenaAckDto setAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(setAck.cmd()).isEqualTo("set");
            assertThat(setAck.success()).isTrue();

            String joinUpdate = client.nextMessage();
            assertThat(joinUpdate)
                    .contains("\"cmd\":\"update\"")
                    .contains("\"state\":\"join\"")
                    .contains("\"title\":\"Partie de test\"")
                    .contains("\"color\":\"green\"")
                    .contains("\"Tester\"");

            // List returns all 12 slots including empty players arrays
            client.sendText("{\"cmd\":\"list\"}");
            String listMsg = client.nextMessage();
            assertThat(listMsg)
                    .contains("\"cmd\":\"list\"")
                    .contains("\"Partie de test\"")
                    .contains("\"join\"")
                    .contains("\"players\":[]");

            // Dismiss (ACK + UPDATE back to empty with explicit empty players array)
            client.sendText("{\"cmd\":\"dismiss\"}");
            ArenaAckDto dismissAck = jsonMapper.readValue(client.nextMessage(), ArenaAckDto.class);
            assertThat(dismissAck.cmd()).isEqualTo("dismiss");
            assertThat(dismissAck.success()).isTrue();

            String emptyUpdate = client.nextMessage();
            assertThat(emptyUpdate)
                    .contains("\"cmd\":\"update\"")
                    .contains("\"state\":\"empty\"")
                    .contains("\"players\":[]")
                    .doesNotContain("\"Partie de test\"")
                    .doesNotContain("\"Tester\"");
        }
    }
}
