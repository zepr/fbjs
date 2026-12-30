package fr.zepr.fb.infrastructure.adapter.out.websocket;

import io.micronaut.context.annotation.Context;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_ARENA;
import static fr.zepr.fb.infrastructure.adapter.out.websocket.WebSocketSessionRegistry.CHANNEL_GAME;

/**
 * Envoie périodiquement des trames PING WebSocket (RFC 6455) pour maintenir
 * les connexions inactives ouvertes (timeout Netty/Micronaut de 5 min et proxies).
 */
@Context
public class WebSocketKeepAliveService {

    private static final Logger log = LoggerFactory.getLogger(WebSocketKeepAliveService.class);
    private static final long PING_INTERVAL_SECONDS = 30L;

    private final ScheduledExecutorService scheduler;

    public WebSocketKeepAliveService(WebSocketSessionRegistry registry) {
        this.scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "fbjs-ws-keepalive");
            thread.setDaemon(true);
            return thread;
        });
        this.scheduler.scheduleAtFixedRate(() -> {
            try {
                registry.pingOpenSessions(CHANNEL_ARENA);
                registry.pingOpenSessions(CHANNEL_GAME);
            } catch (Exception e) {
                log.warn("Erreur lors de l'envoi des pings WebSocket", e);
            }
        }, PING_INTERVAL_SECONDS, PING_INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    @PreDestroy
    void shutdown() {
        scheduler.shutdownNow();
    }
}
