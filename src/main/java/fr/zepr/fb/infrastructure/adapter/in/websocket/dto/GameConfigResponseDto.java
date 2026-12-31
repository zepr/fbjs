package fr.zepr.fb.infrastructure.adapter.in.websocket.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import fr.zepr.fb.domain.model.Game;
import io.micronaut.serde.annotation.Serdeable;

import java.util.List;

@Serdeable
public record GameConfigResponseDto(
        String cmd,
        boolean chain,
        @JsonInclude(JsonInclude.Include.ALWAYS)
        List<GamePlayerDto> players,
        int currentBall,
        int nextBall,
        @JsonInclude(JsonInclude.Include.ALWAYS)
        List<String> pattern,
        long seed
) {
    public static GameConfigResponseDto fromDomain(Game.GameConfigView view) {
        List<GamePlayerDto> playerDtos = view.players().stream()
                .map(p -> new GamePlayerDto(p.gameToken().value(), p.name(), p.role().name()))
                .toList();
        return new GameConfigResponseDto(
                "config",
                view.chainReaction(),
                playerDtos,
                view.boardInit().currentBubble(),
                view.boardInit().nextBubble(),
                view.boardInit().pattern(),
                view.boardInit().seed()
        );
    }
}
