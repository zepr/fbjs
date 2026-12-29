package fr.zepr.fb.infrastructure;

import io.micronaut.websocket.WebSocketSession;
import io.micronaut.websocket.annotation.ClientWebSocket;
import io.micronaut.websocket.annotation.OnClose;
import io.micronaut.websocket.annotation.OnMessage;
import io.micronaut.websocket.annotation.OnOpen;

import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

@ClientWebSocket
public abstract class TestWebSocketClient implements AutoCloseable {

    private final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
    private final CountDownLatch openLatch = new CountDownLatch(1);
    private final CountDownLatch closeLatch = new CountDownLatch(1);
    private volatile WebSocketSession session;

    @OnOpen
    public void onOpen(WebSocketSession session) {
        this.session = session;
        openLatch.countDown();
    }

    @OnMessage
    public void onMessage(String message) {
        messages.offer(message);
    }

    @OnClose
    public void onClose() {
        closeLatch.countDown();
    }

    public abstract void send(String message);

    public void awaitOpen() throws InterruptedException {
        if (!openLatch.await(5, TimeUnit.SECONDS)) {
            throw new IllegalStateException("WebSocket did not open in time");
        }
    }

    public boolean awaitClose(long timeoutSeconds) throws InterruptedException {
        return closeLatch.await(timeoutSeconds, TimeUnit.SECONDS);
    }

    public String nextMessage() throws InterruptedException {
        String message = messages.poll(5, TimeUnit.SECONDS);
        if (message == null) {
            throw new IllegalStateException("Timed out waiting for WebSocket message");
        }
        return message;
    }

    public void sendText(String payload) {
        send(payload);
    }

    @Override
    public void close() {
        WebSocketSession current = this.session;
        if (current != null && current.isOpen()) {
            current.close();
        }
    }
}
