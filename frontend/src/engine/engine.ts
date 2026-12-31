import { TICK_INTERVAL_MS } from '../core/constants';
import { AudioManager } from './audio';
import { InputManager, type ViewportTransform } from './input';
import type { DrawableImage } from './sprites';
import type {
  GameScreenContract,
  InputSnapshot,
  LoadStats,
  Renderable,
  ScreenLoaderConfig,
} from './types';

/** Cache global des images chargées afin d'éviter de retélécharger entre deux parties. */
const imageCache = new Map<string, DrawableImage>();

/** Moteur Canvas 2D modernisé (boucle rAF à pas fixe 40 Hz, cycle de vie sans fuites). */
export class Engine {
  readonly width: number;
  readonly height: number;
  readonly audio: AudioManager;
  readonly input: InputSnapshot;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offCanvas: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly ratio: number;
  private readonly inputManager: InputManager;

  private readonly sprites: Renderable[] = [];
  private background: DrawableImage | null = null;
  private bgColor = '#000000';

  private viewport: ViewportTransform;
  private loader: ScreenLoaderConfig | null = null;
  private pendingScreen: GameScreenContract | null = null;
  private currentScreen: GameScreenContract | null = null;

  private finishCallback: (() => void) | null = null;
  private leaveCallback: (() => void) | null = null;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private destroyed = false;

  private readonly onResize: () => void;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, soundEnabled: boolean) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible d’initialiser le contexte Canvas 2D.');
    }
    this.ctx = ctx;

    this.width = width;
    this.height = height;
    this.ratio = width / height;

    this.offCanvas = document.createElement('canvas');
    this.offCanvas.width = width;
    this.offCanvas.height = height;
    const offCtx = this.offCanvas.getContext('2d');
    if (!offCtx) {
      throw new Error('Impossible d’initialiser le contexte offscreen Canvas 2D.');
    }
    this.offCtx = offCtx;

    this.viewport = { offsetX: 0, offsetY: 0, scale: 1, width, height };
    this.audio = new AudioManager(soundEnabled);
    this.inputManager = new InputManager(this.canvas, () => this.viewport);
    this.input = this.inputManager;

    this.onResize = (): void => {
      this.resize();
    };
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);

    this.resize();
  }

  setLoader(loader: ScreenLoaderConfig): void {
    this.loader = loader;
  }

  onFinish(callback: () => void): void {
    this.finishCallback = callback;
  }

  onLeave(callback: () => void): void {
    this.leaveCallback = callback;
  }

  finish(): void {
    this.finishCallback?.();
  }

  leave(): void {
    const callback = this.leaveCallback;
    this.leaveCallback = null;
    this.destroy();
    callback?.();
  }

  setSoundEnabled(enabled: boolean): void {
    this.audio.setEnabled(enabled);
  }

  addSprite<T extends Renderable>(sprite: T): T {
    this.sprites.push(sprite);
    return sprite;
  }

  setBackground(source: DrawableImage | string): void {
    this.background = typeof source === 'string' ? this.getImage(source) : source;
  }

  setBackgroundColor(color: string): void {
    this.bgColor = color;
  }

  getCachedImage(src: string): DrawableImage | undefined {
    return imageCache.get(src);
  }

  setCachedImage(src: string, image: DrawableImage): void {
    imageCache.set(src, image);
  }

  getImage(src: string): DrawableImage {
    const existing = imageCache.get(src);
    if (existing) {
      return existing;
    }
    const img = new Image();
    img.src = src;
    imageCache.set(src, img);
    return img;
  }

  private loadImageAsync(src: string): Promise<void> {
    const existing = imageCache.get(src);
    if (existing instanceof HTMLCanvasElement) {
      return Promise.resolve();
    }
    if (existing instanceof HTMLImageElement && existing.complete && existing.naturalWidth > 0) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const img = existing instanceof HTMLImageElement ? existing : new Image();
      const done = (): void => {
        resolve();
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      if (!existing) {
        img.src = src;
        imageCache.set(src, img);
      }
    });
  }

  playSound(src: string): void {
    this.audio.play(src);
  }

  start(screen: GameScreenContract): void {
    if (this.destroyed) {
      return;
    }

    this.stopLoop();
    this.currentScreen?.dispose?.();
    this.currentScreen = null;

    this.background = null;
    this.bgColor = '#000000';
    this.sprites.length = 0;

    if (this.loader) {
      const activeLoader = this.loader;
      this.loader = null;
      this.pendingScreen = screen;
      this.startLoaderScreen(activeLoader);
      return;
    }

    this.currentScreen = screen;
    screen.init(this);
    this.startLoop();
  }

  private startLoaderScreen(loader: ScreenLoaderConfig): void {
    const total = Math.max(1, loader.images.length + loader.sounds.length);
    const stats: LoadStats = { loaded: 0, total };

    loader.init(this);
    this.repaint();

    const loadAll = async (): Promise<void> => {
      const tasks: Promise<void>[] = [];

      for (const imgSrc of loader.images) {
        tasks.push(
          this.loadImageAsync(imgSrc).then(() => {
            stats.loaded++;
            if (!this.destroyed) {
              loader.update(this, stats);
              this.repaint();
            }
          }),
        );
      }

      for (const sndSrc of loader.sounds) {
        tasks.push(
          this.audio.preload(sndSrc).then(() => {
            stats.loaded++;
            if (!this.destroyed) {
              loader.update(this, stats);
              this.repaint();
            }
          }),
        );
      }

      await Promise.all(tasks);

      if (this.destroyed) {
        return;
      }

      const next = this.pendingScreen;
      this.pendingScreen = null;
      if (next) {
        this.start(next);
      }
    };

    void loadAll();
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    this.accumulator = 0;

    const frame = (timestamp: number): void => {
      if (this.destroyed) {
        return;
      }

      const delta = Math.min(100, timestamp - this.lastTimestamp);
      this.lastTimestamp = timestamp;
      this.accumulator += delta;

      while (this.accumulator >= TICK_INTERVAL_MS && !this.isDestroyed()) {
        this.currentScreen?.update(this);
        this.accumulator -= TICK_INTERVAL_MS;
      }

      if (!this.isDestroyed()) {
        this.repaint();
        this.rafId = requestAnimationFrame(frame);
      }
    };

    this.rafId = requestAnimationFrame(frame);
  }

  private isDestroyed(): boolean {
    return this.destroyed;
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize(): void {
    const newWidth = window.innerWidth;
    const newHeight = window.innerHeight;

    this.canvas.width = newWidth;
    this.canvas.height = newHeight;

    const newRatio = newWidth / Math.max(1, newHeight);
    let offsetX: number;
    let offsetY: number;
    let scale: number;

    if (newRatio > this.ratio) {
      const realWidth = newHeight * this.ratio;
      offsetX = (newWidth - realWidth) / 2;
      offsetY = 0;
      scale = newHeight / this.height;
    } else {
      const realHeight = newWidth / this.ratio;
      offsetX = 0;
      offsetY = (newHeight - realHeight) / 2;
      scale = newWidth / this.width;
    }

    this.viewport = {
      offsetX,
      offsetY,
      scale,
      width: this.width,
      height: this.height,
    };

    this.repaint();
  }

  repaint(): void {
    if (this.background) {
      this.offCtx.drawImage(this.background, 0, 0);
    } else {
      this.offCtx.fillStyle = this.bgColor;
      this.offCtx.fillRect(0, 0, this.width, this.height);
    }

    this.sprites.sort((a, b) => a.getIndex() - b.getIndex());

    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      if (!sprite) continue;
      if (sprite.isDestroyed()) {
        this.sprites.splice(i, 1);
        i--;
      } else {
        sprite.render(this.offCtx);
      }
    }

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(
      this.offCanvas,
      this.viewport.offsetX,
      this.viewport.offsetY,
      this.width * this.viewport.scale,
      this.height * this.viewport.scale,
    );
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.stopLoop();
    this.currentScreen?.dispose?.();
    this.currentScreen = null;
    this.pendingScreen = null;
    this.sprites.length = 0;
    this.inputManager.destroy();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
  }
}
