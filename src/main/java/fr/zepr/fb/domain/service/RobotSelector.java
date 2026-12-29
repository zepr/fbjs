package fr.zepr.fb.domain.service;

import java.util.Objects;
import java.util.random.RandomGenerator;

public final class RobotSelector {

    private final RandomGenerator randomGenerator;

    public RobotSelector(RandomGenerator randomGenerator) {
        this.randomGenerator = Objects.requireNonNull(randomGenerator, "randomGenerator must not be null");
    }

    public String pickRandom() {
        int index = randomGenerator.nextInt(RobotCatalog.FAMOUS_ROBOTS.size());
        return RobotCatalog.FAMOUS_ROBOTS.get(index);
    }
}
