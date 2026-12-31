import {
  ControlAction,
  GameStep,
  type ControlActionValue,
  type GameState,
} from '../../core/types';
import type { Engine } from '../../engine/engine';
import type { GameTransport } from '../../network/game-transport';
import { BasePlayer, type PlayerCallbacks } from './base-player';

/** Joueur distant piloté par la file de messages reçus via WebSocket. */
export class NetPlayer extends BasePlayer {
  constructor(
    name: string,
    token: string,
    gameState: GameState,
    engine: Engine,
    transport: GameTransport,
    players: Map<string, BasePlayer>,
    callbacks: PlayerCallbacks,
  ) {
    super(name, token, gameState, engine, transport, false, players, callbacks);
  }

  protected computeControl(): ControlActionValue {
    const action = this.actions[0];
    if (!action) {
      return ControlAction.None;
    }

    switch (action.action) {
      case 'fire':
        if (action.direction < this.launcherAngle) {
          return ControlAction.Left;
        }
        if (action.direction > this.launcherAngle) {
          return ControlAction.Right;
        }
        if (this.gameState.step === GameStep.Ready) {
          this.actions.shift();
          this.gameState.launchBall = this.gameState.nextBall;
          this.gameState.nextBall = action.nextBall;
          this.gameState.newLine = action.newLine;
          this.gameState.upLine = action.upLine;
          return ControlAction.Fire;
        }
        return ControlAction.None;

      case 'send':
        if (this.gameState.step === GameStep.Ready) {
          for (const [targetToken, count] of Object.entries(action.dispatch)) {
            const targetPlayer = this.players.get(targetToken);
            targetPlayer?.addBalls(count, targetPlayer.netSend);
          }
          this.actions.shift();
        }
        return ControlAction.None;

      case 'confirm': {
        const targetPlayer = this.players.get(action.token);
        targetPlayer?.confirmBalls(action.count);
        this.actions.shift();
        return ControlAction.None;
      }

      default:
        return ControlAction.None;
    }
  }
}
