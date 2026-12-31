import {
  HURRY_AUTO_FIRE_TICKS,
  HURRY_BLINK_INTERVAL,
  HURRY_WARN_TICKS,
} from '../../core/constants';
import {
  ControlAction,
  GameStep,
  KeyBinding,
  type ControlActionValue,
  type GameState,
} from '../../core/types';
import type { Engine } from '../../engine/engine';
import type { InputSnapshot } from '../../engine/types';
import type { GameTransport } from '../../network/game-transport';
import { SOUND } from '../assets';
import { BasePlayer, type PlayerCallbacks } from './base-player';

/** Joueur humain contrôlé au clavier et/ou au tactile, avec minuteur Hurry up. */
export class LocalPlayer extends BasePlayer {
  private hurryTicks = 0;
  private touchMove = false;

  constructor(
    name: string,
    token: string,
    gameState: GameState,
    engine: Engine,
    transport: GameTransport,
    players: Map<string, BasePlayer>,
    callbacks: PlayerCallbacks,
  ) {
    super(name, token, gameState, engine, transport, true, players, callbacks);
  }

  protected computeControl(input: InputSnapshot): ControlActionValue {
    let control: ControlActionValue = ControlAction.None;

    if (input.isEscape() && this.gameState.useCompressor) {
      this.engine.leave();
      return ControlAction.None;
    }

    if ((this.gameState.keys & KeyBinding.Left) !== 0) {
      if (input.isLeftP1()) control = ControlAction.Left;
      if (input.isRightP1()) control = ControlAction.Right;
      if (input.isFireP1()) control = ControlAction.Fire;
    }

    if ((this.gameState.keys & KeyBinding.Right) !== 0) {
      if (input.isLeftP2()) control = ControlAction.Left;
      if (input.isRightP2()) control = ControlAction.Right;
      if (input.isFireP2()) control = ControlAction.Fire;
    }

    if (this.gameState.endOfGame && input.isConfirmQuit()) {
      control = ControlAction.Quit;
    }

    // Contrôles tactiles
    if (input.touchesX.length === 1) {
      const touchX = input.touchesX[0];
      if (touchX !== undefined) {
        this.touchMove = true;
        const localDir = touchX - 140;
        if (localDir < 0) {
          control = ControlAction.Left;
        } else if (localDir > 360) {
          control = ControlAction.Right;
        } else {
          const targetAngle = (localDir - 180) / 2;
          if (targetAngle + 3 < this.launcherAngle) {
            control = ControlAction.Left;
          } else if (targetAngle - 3 > this.launcherAngle) {
            control = ControlAction.Right;
          } else {
            control = ControlAction.None;
          }
        }
      }
    } else if (this.touchMove) {
      this.touchMove = false;
      control = ControlAction.Fire;
    }

    // Hurry up
    if (this.gameState.step === GameStep.Ready) {
      this.hurryTicks++;
      if (this.hurryTicks >= HURRY_WARN_TICKS) {
        if (this.hurryTicks % HURRY_BLINK_INTERVAL === 0) {
          this.view.blinkHurry();
          if (this.view.hasHurry()) {
            this.engine.playSound(SOUND.hurry);
          }
        }
        if (this.hurryTicks >= HURRY_AUTO_FIRE_TICKS) {
          control = ControlAction.Fire;
        }
      }

      if (control === ControlAction.Fire) {
        this.hurryTicks = 0;
        this.view.removeHurry();
      }
    }

    return control;
  }
}
