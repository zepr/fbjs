import type { BoardPosition } from '../../core/types';
import type { Engine } from '../../engine/engine';
import type { DrawableImage } from '../../engine/sprites';
import type { Renderable } from '../../engine/types';

/** Jauge verticale affichant les bulles malus en attente (bananes = 1, tomates = 8). */
export class GageSprite implements Renderable {
  private readonly x: number;
  private readonly y: number;
  private readonly mini: boolean;
  private readonly bananeImg: DrawableImage;
  private readonly tomateImg: DrawableImage;
  private balls = 0;

  constructor(engine: Engine, position: BoardPosition, mini: boolean) {
    this.mini = mini;

    if (position.gage === 'right') {
      this.x = position.x + (mini ? 128 : 268);
    } else {
      this.x = position.x - (mini ? 16 : 34);
    }

    if (position.gage === 'low-left') {
      this.y = position.y + 408;
    } else {
      this.y = position.y + (mini ? 152 : 346);
    }

    this.bananeImg = engine.getImage(mini ? '/game/images/banane-mini.png' : '/game/images/banane.png');
    this.tomateImg = engine.getImage(mini ? '/game/images/tomate-mini.png' : '/game/images/tomate.png');

    engine.addSprite(this);
  }

  getIndex(): number {
    return 1;
  }

  isDestroyed(): boolean {
    return false;
  }

  addBalls(count: number): void {
    this.balls += count;
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (this.balls < 0) {
      return;
    }

    const red = this.balls >> 3;
    const yellow = this.balls & 7;
    const step = this.mini ? 6 : 10;

    let posY = 0;
    for (let i = 0; i < red; i++) {
      ctx.drawImage(this.tomateImg, this.x, this.y + posY);
      posY -= step;
    }
    for (let i = 0; i < yellow; i++) {
      ctx.drawImage(this.bananeImg, this.x + (this.mini ? 2 : 3), this.y + posY);
      posY -= step;
    }
  }
}
