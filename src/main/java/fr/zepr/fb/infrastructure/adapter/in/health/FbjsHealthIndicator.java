package fr.zepr.fb.infrastructure.adapter.in.health;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.application.port.in.GameUseCase;
import io.micronaut.health.HealthStatus;
import io.micronaut.management.health.indicator.HealthIndicator;
import io.micronaut.management.health.indicator.HealthResult;
import jakarta.inject.Singleton;
import org.reactivestreams.Publisher;
import reactor.core.publisher.Mono;

import java.util.Map;

@Singleton
public class FbjsHealthIndicator implements HealthIndicator {

    private final ArenaUseCase arenaUseCase;
    private final GameUseCase gameUseCase;

    public FbjsHealthIndicator(ArenaUseCase arenaUseCase, GameUseCase gameUseCase) {
        this.arenaUseCase = arenaUseCase;
        this.gameUseCase = gameUseCase;
    }

    @Override
    public Publisher<HealthResult> getResult() {
        return Mono.fromSupplier(() -> {
            ArenaUseCase.ArenaMetrics arena = arenaUseCase.metrics();
            GameUseCase.GameMetrics game = gameUseCase.metrics();
            return HealthResult.builder("fbjs", HealthStatus.UP)
                    .details(Map.of(
                            "arenaSessions", arena.activeSessions(),
                            "occupiedSlots", arena.occupiedSlots(),
                            "totalSlots", arena.totalSlots(),
                            "runningGames", game.runningGames(),
                            "gameSessions", game.activeSessions()
                    ))
                    .build();
        });
    }
}
