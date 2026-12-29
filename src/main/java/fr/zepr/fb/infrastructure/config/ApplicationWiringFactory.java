package fr.zepr.fb.infrastructure.config;

import fr.zepr.fb.application.port.in.ArenaUseCase;
import fr.zepr.fb.application.port.in.GameUseCase;
import fr.zepr.fb.application.port.out.ArenaOutboundPort;
import fr.zepr.fb.application.port.out.ArenaRepository;
import fr.zepr.fb.application.port.out.GameOutboundPort;
import fr.zepr.fb.application.port.out.GameRepository;
import fr.zepr.fb.application.service.ArenaApplicationService;
import fr.zepr.fb.application.service.ArenaConfig;
import fr.zepr.fb.application.service.GameApplicationService;
import fr.zepr.fb.domain.service.GameBoardGenerator;
import fr.zepr.fb.domain.service.RobotSelector;
import io.micronaut.context.annotation.Factory;
import jakarta.annotation.PreDestroy;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import reactor.core.scheduler.Scheduler;
import reactor.core.scheduler.Schedulers;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadLocalRandom;
import java.util.random.RandomGenerator;

@Factory
public class ApplicationWiringFactory {

    public static final String VT_SCHEDULER = "virtualThreadScheduler";

    private ExecutorService virtualThreadExecutor;
    private Scheduler virtualThreadScheduler;

    @Singleton
    public RandomGenerator randomGenerator() {
        return new RandomGenerator() {
            @Override
            public long nextLong() {
                return ThreadLocalRandom.current().nextLong();
            }

            @Override
            public int nextInt(int bound) {
                return ThreadLocalRandom.current().nextInt(bound);
            }
        };
    }

    @Singleton
    @Named(VT_SCHEDULER)
    public Scheduler virtualThreadScheduler() {
        virtualThreadExecutor = Executors.newVirtualThreadPerTaskExecutor();
        virtualThreadScheduler = Schedulers.fromExecutorService(virtualThreadExecutor, "fbjs-vt");
        return virtualThreadScheduler;
    }

    @Singleton
    public RobotSelector robotSelector(RandomGenerator randomGenerator) {
        return new RobotSelector(randomGenerator);
    }

    @Singleton
    public GameBoardGenerator gameBoardGenerator(RandomGenerator randomGenerator) {
        return new GameBoardGenerator(randomGenerator);
    }

    @Singleton
    public ArenaConfig arenaConfig(FbjsProperties properties) {
        return new ArenaConfig(
                properties.getDefaultUsername(),
                properties.getDefaultSlotTitle(),
                properties.getMinUsernameLength(),
                properties.getMaxUsernameLength(),
                properties.getMaxTitleLength()
        );
    }

    @Singleton
    public ArenaUseCase arenaUseCase(
            ArenaRepository arenaRepository,
            GameRepository gameRepository,
            ArenaOutboundPort arenaOutboundPort,
            RobotSelector robotSelector,
            GameBoardGenerator gameBoardGenerator,
            ArenaConfig arenaConfig,
            @Named(VT_SCHEDULER) Scheduler vtScheduler
    ) {
        return new ArenaApplicationService(
                arenaRepository,
                gameRepository,
                arenaOutboundPort,
                robotSelector,
                gameBoardGenerator,
                arenaConfig,
                vtScheduler
        );
    }

    @Singleton
    public GameUseCase gameUseCase(
            GameRepository gameRepository,
            GameOutboundPort gameOutboundPort,
            ArenaUseCase arenaUseCase,
            @Named(VT_SCHEDULER) Scheduler vtScheduler
    ) {
        return new GameApplicationService(
                gameRepository,
                gameOutboundPort,
                arenaUseCase,
                vtScheduler
        );
    }

    @PreDestroy
    public void shutdown() {
        if (virtualThreadScheduler != null) {
            virtualThreadScheduler.dispose();
        }
        if (virtualThreadExecutor != null) {
            virtualThreadExecutor.close();
        }
    }
}
