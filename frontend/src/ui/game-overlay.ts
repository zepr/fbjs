import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../core/constants';
import { Engine } from '../engine/engine';
import { LoaderScreen } from '../game/loader-screen';
import type { GameScreenContract } from '../engine/types';
import type { SoundStateController } from './helpers';

/** Gère le canvas plein écran unique de la SPA et le cycle de vie des moteurs de partie. */
export class GameOverlayHost {
  readonly canvas: HTMLCanvasElement;
  private readonly sound: SoundStateController;
  private activeEngine: Engine | null = null;
  private onCloseCallback: (() => void) | null = null;

  constructor(sound: SoundStateController) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'popup-game';
    this.sound = sound;

    this.sound.onChange((enabled) => {
      this.activeEngine?.setSoundEnabled(enabled);
    });
  }

  launch(screen: GameScreenContract, onClose?: () => void): void {
    this.stop();

    this.onCloseCallback = onClose ?? null;
    this.canvas.classList.add('popup-show');
    document.body.classList.add('has-modal');

    const engine = new Engine(this.canvas, CANVAS_WIDTH, CANVAS_HEIGHT, this.sound.isEnabled());
    this.activeEngine = engine;

    engine.setLoader(new LoaderScreen());
    engine.onLeave(() => {
      if (this.activeEngine === engine) {
        this.activeEngine = null;
      }
      this.canvas.classList.remove('popup-show');
      document.body.classList.remove('has-modal');
      const cb = this.onCloseCallback;
      this.onCloseCallback = null;
      cb?.();
    });

    engine.start(screen);
  }

  stop(): void {
    if (this.activeEngine) {
      const engine = this.activeEngine;
      this.activeEngine = null;
      engine.destroy();
    }
    this.canvas.classList.remove('popup-show');
    document.body.classList.remove('has-modal');
    const cb = this.onCloseCallback;
    this.onCloseCallback = null;
    cb?.();
  }
}
