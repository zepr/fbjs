package fr.zepr.fb.domain.model;

public class DomainException extends RuntimeException {

    private final ErrorCode code;

    public DomainException(ErrorCode code, String message) {
        super(message);
        this.code = code;
    }

    public ErrorCode code() {
        return code;
    }

    public enum ErrorCode {
        INVALID_USERNAME,
        INVALID_SLOT_INDEX,
        INVALID_SLOT_COLOR,
        ALREADY_IN_SLOT,
        NOT_IN_SLOT,
        SLOT_NOT_EMPTY,
        SLOT_NOT_JOINABLE,
        SLOT_FULL,
        SLOT_RUNNING,
        NOT_OWNER,
        INVALID_STATE,
        NOT_ENOUGH_PLAYERS,
        GAME_NOT_FOUND
    }
}
