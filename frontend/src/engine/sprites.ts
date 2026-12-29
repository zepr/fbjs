import type { Renderable } from './types';

export type DrawableImage = HTMLImageElement | HTMLCanvasElement;

function getDrawableSize(img: DrawableImage): { width: number; height: number } {
  return {
    width: img.width,
    height: img.height,
  };
}

/** Retournement horizontal synchrone via canvas offscreen (évite les race conditions toDataURL). */
export function flipImageHorizontal(img: DrawableImage): HTMLCanvasElement {
  const { width, height } = getDrawableSize(img);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
  }
  return canvas;
}

/** Redimensionnement synchrone via canvas offscreen (évite les race conditions toDataURL). */
export function scaleImage(img: DrawableImage, factor: number): HTMLCanvasElement {
  const { width, height } = getDrawableSize(img);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * factor));
  canvas.height = Math.max(1, Math.round(height * factor));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(factor, factor);
    ctx.drawImage(img, 0, 0);
  }
  return canvas;
}

export class Sprite implements Renderable {
  protected readonly img: DrawableImage;
  x: number;
  y: number;
  private index: number;
  private rotation = 0;
  private zoom = 1;
  private destroyed = false;

  constructor(img: DrawableImage, x = 0, y = 0, index = 1) {
    this.img = img;
    this.x = x;
    this.y = y;
    this.index = index;
  }

  move(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
  }

  moveTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  getX(): number {
    return this.x;
  }

  getY(): number {
    return this.y;
  }

  getIndex(): number {
    return this.index;
  }

  setIndex(index: number): void {
    this.index = index;
  }

  rotate(rad: number): void {
    this.rotation = rad;
  }

  setZoom(ratio: number): void {
    this.zoom = ratio;
  }

  resetZoom(): void {
    this.zoom = 1;
  }

  remove(): void {
    this.destroyed = true;
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { width, height } = getDrawableSize(this.img);

    if (this.rotation !== 0) {
      ctx.save();
      ctx.translate(this.x + width / 2, this.y + height / 2);
      ctx.rotate(this.rotation);
      ctx.drawImage(this.img, -width / 2, -height / 2);
      ctx.restore();
      return;
    }

    if (this.zoom === 1) {
      ctx.drawImage(this.img, this.x, this.y);
    } else if (this.zoom > 0) {
      const w = width * this.zoom;
      const h = height * this.zoom;
      const nx = this.x + (width - w) / 2;
      const ny = this.y + (height - h) / 2;
      ctx.drawImage(this.img, nx, ny, w, h);
    }
  }
}

export const ClipFlip = {
  None: 0,
  Horizontal: 1,
  Vertical: 2,
  Both: 3,
} as const;
export type ClipFlipBits = (typeof ClipFlip)[keyof typeof ClipFlip];

export class ClipSprite extends Sprite {
  private readonly clipWidth: number;
  private readonly clipHeight: number;
  private readonly flipBits: ClipFlipBits;
  private readonly cols: number;
  private readonly rows: number;
  private clipIndexX = 0;
  private clipIndexY = 0;

  constructor(
    img: DrawableImage,
    x: number,
    y: number,
    index: number,
    clipWidth: number,
    clipHeight: number,
    flipBits: ClipFlipBits = ClipFlip.None,
  ) {
    super(img, x, y, index);
    this.clipWidth = clipWidth;
    this.clipHeight = clipHeight;
    this.flipBits = flipBits;

    const { width, height } = getDrawableSize(img);
    this.cols = Math.max(1, Math.floor(width / clipWidth));
    this.rows = Math.max(1, Math.floor(height / clipHeight));
  }

  setClipIndex(idx: number): void {
    let col = idx % this.cols;
    if (this.flipBits === ClipFlip.Horizontal || this.flipBits === ClipFlip.Both) {
      col = this.cols - col - 1;
    }

    let row = Math.floor(idx / this.cols) % this.rows;
    if (this.flipBits === ClipFlip.Vertical || this.flipBits === ClipFlip.Both) {
      row = this.rows - row - 1;
    }

    this.clipIndexX = col;
    this.clipIndexY = row;
  }

  override render(ctx: CanvasRenderingContext2D): void {
    const sx = this.clipIndexX * this.clipWidth;
    const sy = this.clipIndexY * this.clipHeight;
    ctx.drawImage(
      this.img,
      sx,
      sy,
      this.clipWidth,
      this.clipHeight,
      this.x,
      this.y,
      this.clipWidth,
      this.clipHeight,
    );
  }
}

export class TextSprite implements Renderable {
  private text: string;
  private readonly color: string;
  private readonly font: string;
  private x: number;
  private y: number;
  private index: number;
  private destroyed = false;

  constructor(text: string, color: string, font: string, x = 0, y = 0, index = 1) {
    this.text = text;
    this.color = color;
    this.font = font;
    this.x = x;
    this.y = y;
    this.index = index;
  }

  getIndex(): number {
    return this.index;
  }

  setText(text: string): void {
    this.text = text;
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  remove(): void {
    this.destroyed = true;
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.font = this.font;
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, this.y);
  }
}
