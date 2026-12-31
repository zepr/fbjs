package fr.zepr.fb.infrastructure;

import fr.zepr.fb.infrastructure.adapter.in.websocket.dto.ArenaAckDto;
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
class GameWebSocketIntegrationTest {

    @Inject
    EmbeddedServer server;

    @Inject
    WebSocketClient webSocketClient;

    @Inject
    JsonMapper jsonMapper;

    @Test
    void runsCompleteTwoPlayerMatchIncludingPeerRelayVictoryAndSlotRelease() throws Exception {
        URI arenaUri = wsUri("/fb/multi/websocket/arena");
        URI gameUri = wsUri("/fb/multi/websocket/game");

        try (TestWebSocketClient arena1 = connectWs(arenaUri);
             TestWebSocketClient arena2 = connectWs(arenaUri)) {

            arena1.sendText("{\"cmd\":\"connect\",\"name\":\"Alice\"}");
            String token1 = jsonMapper.readValue(arena1.nextMessage(), ArenaAckDto.class).message();

            arena2.sendText("{\"cmd\":\"connect\",\"name\":\"Bob\"}");
            String token2 = jsonMapper.readValue(arena2.nextMessage(), ArenaAckDto.class).message();

            // Alice owns & configures slot 0
            arena1.sendText("{\"cmd\":\"own\",\"idx\":\"0\"}");
            assertThat(arena1.nextMessage()).contains("\"cmd\":\"own\"");
            assertThat(arena1.nextMessage()).contains("\"state\":\"config\"");
            assertThat(arena2.nextMessage()).contains("\"state\":\"config\"");

            arena1.sendText("{\"cmd\":\"set\",\"title\":\"Duel\",\"color\":\"blue\",\"chain\":true,\"robot\":false}");
            assertThat(arena1.nextMessage()).contains("\"cmd\":\"set\"");
            assertThat(arena1.nextMessage()).contains("\"state\":\"join\"");
            assertThat(arena2.nextMessage()).contains("\"state\":\"join\"");

            // Bob joins slot 0
            arena2.sendText("{\"cmd\":\"join\",\"idx\":\"0\"}");
            assertThat(arena2.nextMessage()).contains("\"cmd\":\"join\"");
            assertThat(arena1.nextMessage()).contains("\"Bob\"");
            assertThat(arena2.nextMessage()).contains("\"Bob\"");

            // Alice starts the game
            arena1.sendText("{\"cmd\":\"start\"}");
            assertThat(arena1.nextMessage()).contains("\"cmd\":\"start\"");
            assertThat(arena2.nextMessage()).contains("\"cmd\":\"start\"");
            assertThat(arena1.nextMessage()).contains("\"state\":\"run\"");
            assertThat(arena2.nextMessage()).contains("\"state\":\"run\"");

            // Both connect to /game
            try (TestWebSocketClient game1 = connectWs(gameUri);
                 TestWebSocketClient game2 = connectWs(gameUri)) {

                game1.sendText("{\"type\":\"srv::\",\"cmd\":\"connect\",\"token\":\"" + token1 + "\"}");
                String cfg1 = game1.nextMessage();
                assertThat(cfg1)
                        .contains("\"cmd\":\"config\"")
                        .contains("\"chain\":true")
                        .contains("\"type\":\"player\"")
                        .contains("\"type\":\"opponent\"")
                        .contains("\"currentBall\":")
                        .contains("\"nextBall\":")
                        .contains("\"pattern\":")
                        .contains("\"seed\":");

                game2.sendText("{\"type\":\"srv::\",\"cmd\":\"connect\",\"token\":\"" + token2 + "\"}");
                String cfg2 = game2.nextMessage();
                assertThat(cfg2).contains("\"cmd\":\"config\"").contains("\"seed\":");

                long seed1 = jsonMapper.readValue(cfg1, java.util.Map.class) instanceof java.util.Map<?, ?> m1
                        ? ((Number) m1.get("seed")).longValue()
                        : -1L;
                long seed2 = jsonMapper.readValue(cfg2, java.util.Map.class) instanceof java.util.Map<?, ?> m2
                        ? ((Number) m2.get("seed")).longValue()
                        : -2L;
                assertThat(seed1).isBetween(0L, 0xFFFF_FFFFL).isEqualTo(seed2);

                assertThat(game1.nextMessage()).contains("\"cmd\":\"start\"");
                assertThat(game2.nextMessage()).contains("\"cmd\":\"start\"");

                // Peer relay preserves raw gameplay JSON (including arbitrary color from an older client)
                String firePayload = "{\"action\":\"fire\",\"token\":\"p1\",\"direction\":-15,\"nextBall\":4,\"newLine\":null,\"upLine\":null}";
                game1.sendText(firePayload);
                assertThat(game2.nextMessage()).isEqualTo(firePayload);

                String legacyFirePayload = "{\"action\":\"fire\",\"token\":\"p2\",\"direction\":10,\"nextBall\":7,\"newLine\":null,\"upLine\":null}";
                game2.sendText(legacyFirePayload);
                assertThat(game1.nextMessage()).isEqualTo(legacyFirePayload);

                // Bob loses -> victory p1 + slot 0 released to empty
                game2.sendText("{\"type\":\"srv::\",\"cmd\":\"lost\",\"token\":\"p2\"}");
                assertThat(game1.nextMessage()).contains("\"cmd\":\"victory\"").contains("\"token\":\"p1\"");
                assertThat(game2.nextMessage()).contains("\"cmd\":\"victory\"").contains("\"token\":\"p1\"");

                assertThat(arena1.nextMessage()).contains("\"state\":\"empty\"").contains("\"players\":[]");
                assertThat(arena2.nextMessage()).contains("\"state\":\"empty\"").contains("\"players\":[]");
            }
        }
    }

    @Test
    void nonOwnerDisconnectSendsGameTokenAndVictoryAndReleasesSlot() throws Exception {
        URI arenaUri = wsUri("/fb/multi/websocket/arena");
        URI gameUri = wsUri("/fb/multi/websocket/game");

        try (TestWebSocketClient arena1 = connectWs(arenaUri);
             TestWebSocketClient arena2 = connectWs(arenaUri)) {

            arena1.sendText("{\"cmd\":\"connect\",\"name\":\"Alice\"}");
            String token1 = jsonMapper.readValue(arena1.nextMessage(), ArenaAckDto.class).message();

            arena2.sendText("{\"cmd\":\"connect\",\"name\":\"Bob\"}");
            String token2 = jsonMapper.readValue(arena2.nextMessage(), ArenaAckDto.class).message();

            arena1.sendText("{\"cmd\":\"own\",\"idx\":\"1\"}");
            arena1.nextMessage(); arena1.nextMessage(); arena2.nextMessage();

            arena1.sendText("{\"cmd\":\"set\",\"title\":\"DropTest\",\"color\":\"pink\",\"chain\":false,\"robot\":false}");
            arena1.nextMessage(); arena1.nextMessage(); arena2.nextMessage();

            arena2.sendText("{\"cmd\":\"join\",\"idx\":\"1\"}");
            arena2.nextMessage(); arena1.nextMessage(); arena2.nextMessage();

            arena1.sendText("{\"cmd\":\"start\"}");
            arena1.nextMessage(); arena2.nextMessage(); arena1.nextMessage(); arena2.nextMessage();

            try (TestWebSocketClient game1 = connectWs(gameUri);
                 TestWebSocketClient game2 = connectWs(gameUri)) {

                game1.sendText("{\"type\":\"srv::\",\"cmd\":\"connect\",\"token\":\"" + token1 + "\"}");
                game1.nextMessage();

                game2.sendText("{\"type\":\"srv::\",\"cmd\":\"connect\",\"token\":\"" + token2 + "\"}");
                game2.nextMessage();

                game1.nextMessage(); // start
                game2.nextMessage(); // start

                // Bob closes game tab cleanly
                game2.close();

                String discMsg = game1.nextMessage();
                assertThat(discMsg)
                        .contains("\"cmd\":\"disconnected\"")
                        .contains("\"token\":\"p2\"");

                String victoryMsg = game1.nextMessage();
                assertThat(victoryMsg)
                        .contains("\"cmd\":\"victory\"")
                        .contains("\"token\":\"p1\"");

                assertThat(arena1.nextMessage()).contains("\"id\":1").contains("\"state\":\"empty\"").contains("\"players\":[]");
                assertThat(arena2.nextMessage()).contains("\"id\":1").contains("\"state\":\"empty\"").contains("\"players\":[]");
            }
        }
    }

    private URI wsUri(String path) {
        return UriBuilder.of(server.getURI())
                .scheme("ws")
                .path(path)
                .build();
    }

    private TestWebSocketClient connectWs(URI uri) throws InterruptedException {
        TestWebSocketClient client = Mono.from(
                webSocketClient.connect(TestWebSocketClient.class, uri)
        ).block();
        assertThat(client).isNotNull();
        client.awaitOpen();
        return client;
    }
}
