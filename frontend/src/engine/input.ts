import type { InputSnapshot } from './types';

export interface ViewportTransform {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
}

/** Gestionnaire unifié clavier (QWERTY/AZERTY) et tactile avec nettoyage complet. */
export class InputManager implements InputSnapshot {
  private readonly pressedCodes = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly tx: number[] = [];
  private readonly ty: number[] = [];
  private readonly canvas: HTMLCanvasElement;
  private readonly getViewport: () => ViewportTransform;

  private readonly onKeyDown: (event: KeyboardEvent) => void;
  private readonly onKeyUp: (event: KeyboardEvent) => void;
  private readonly onBlur: () => void;
  private readonly onTouchStart: (event: TouchEvent) => void;
  private readonly onTouchMove: (event: TouchEvent) => void;
  private readonly onTouchEnd: (event: TouchEvent) => void;

  constructor(canvas: HTMLCanvasElement, getViewport: () => ViewportTransform) {
    this.canvas = canvas;
    this.getViewport = getViewport;

    this.onKeyDown = (event: KeyboardEvent): void => {
      this.pressedCodes.add(event.code);
      this.pressedKeys.add(event.key.toLowerCase());
      if (
        event.code === 'ArrowUp' ||
        event.code === 'ArrowDown' ||
        event.code === 'ArrowLeft' ||
        event.code === 'ArrowRight' ||
        event.code === 'Space'
      ) {
        event.preventDefault();
      }
      event.stopPropagation();
    };

    this.onKeyUp = (event: KeyboardEvent): void => {
      this.pressedCodes.delete(event.code);
      this.pressedKeys.delete(event.key.toLowerCase());
      event.stopPropagation();
    };

    this.onBlur = (): void => {
      this.pressedCodes.clear();
      this.pressedKeys.clear();
      this.tx.length = 0;
      this.ty.length = 0;
    };

    const handleTouch = (event: TouchEvent): void => {
      event.preventDefault();
      this.updateTouches(event.touches);
    };

    this.onTouchStart = handleTouch;
    this.onTouchMove = handleTouch;
    this.onTouchEnd = handleTouch;

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this.onTouchEnd, { passive: false });
  }

  private updateTouches(touches: TouchList): void {
    const vp = this.getViewport();
    const scale = vp.scale > 0 ? vp.scale : 1;
    this.tx.length = 0;
    this.ty.length = 0;

    for (const touch of Array.from(touches)) {
      const localX = Math.min(vp.width, Math.max(0, (touch.pageX - vp.offsetX) / scale));
      const localY = Math.min(vp.height, Math.max(0, (touch.pageY - vp.offsetY) / scale));
      this.tx.push(localX);
      this.ty.push(localY);
    }
  }

  get touchesX(): readonly number[] {
    return this.tx;
  }

  get touchesY(): readonly number[] {
    return this.ty;
  }

  isLeftP1(): boolean {
    return this.pressedKeys.has('w') || this.pressedKeys.has('z');
  }

  isRightP1(): boolean {
    return this.pressedKeys.has('c');
  }

  isFireP1(): boolean {
    return this.pressedKeys.has('s');
  }

  isLeftP2(): boolean {
    return this.pressedCodes.has('ArrowLeft');
  }

  isRightP2(): boolean {
    return this.pressedCodes.has('ArrowRight');
  }

  isFireP2(): boolean {
    return this.pressedCodes.has('ArrowUp');
  }

  isEscape(): boolean {
    return this.pressedCodes.has('Escape');
  }

  isConfirmQuit(): boolean {
    return this.pressedCodes.has('Space') || this.pressedCodes.has('ArrowUp') || this.pressedKeys.has('s');
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    this.canvas.removeEventListener('touchend', this.onTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.onTouchEnd);
    this.onBlur();
  }
}
