import type { Engine } from './engine';

export interface Renderable {
  getIndex(): number;
  isDestroyed(): boolean;
  render(ctx: CanvasRenderingContext2D): void;
}

export interface LoadStats {
  loaded: number;
  total: number;
}

export interface ScreenLoaderConfig {
  readonly images: readonly string[];
  readonly sounds: readonly string[];
  init(engine: Engine): void;
  update(engine: Engine, stats: LoadStats): void;
}

export interface GameScreenContract {
  init(engine: Engine): void;
  update(engine: Engine): void;
  dispose?(): void;
}

export interface InputSnapshot {
  isLeftP1(): boolean;
  isRightP1(): boolean;
  isFireP1(): boolean;
  isLeftP2(): boolean;
  isRightP2(): boolean;
  isFireP2(): boolean;
  isEscape(): boolean;
  isConfirmQuit(): boolean;
  readonly touchesX: readonly number[];
  readonly touchesY: readonly number[];
}
