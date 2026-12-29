package fr.zepr.fb.infrastructure.config;

import io.micronaut.context.annotation.ConfigurationProperties;
import io.micronaut.core.bind.annotation.Bindable;

@ConfigurationProperties("fbjs.arena")
public interface FbjsProperties {

    @Bindable(defaultValue = "12")
    int getNbSlots();

    @Bindable(defaultValue = "5")
    int getMaxPlayersPerSlot();

    @Bindable(defaultValue = "Anonymous")
    String getDefaultUsername();

    @Bindable(defaultValue = "Pas d'inspiration")
    String getDefaultSlotTitle();

    @Bindable(defaultValue = "2")
    int getMinUsernameLength();

    @Bindable(defaultValue = "16")
    int getMaxUsernameLength();

    @Bindable(defaultValue = "16")
    int getMaxTitleLength();
}
