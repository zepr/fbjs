import {
  BUBBLE_DIAMETER,
  BUBBLE_HALF,
  BUBBLE_ROW_HEIGHT,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GRID_COLS,
  GRID_ROWS,
  GRID_VISIBLE_ROWS,
  MINI_BUBBLE_COL_WIDTH,
  MINI_BUBBLE_HALF,
  MINI_BUBBLE_ROW_HEIGHT,
} from '../../core/constants';
import { isOddRow } from '../../core/grid';
import { cellToPixel } from '../../core/physics';
import {
  parseCellValue,
  type Ball,
  type BoardPosition,
  type BubbleColor,
  type GameState,
  type GridCell,
  type MarkGrid,
  type PhysicsState,
  type PixelPoint,
} from '../../core/types';
import type { Engine } from '../../engine/engine';
import { Sprite } from '../../engine/sprites';
import { getBubbleImagePath } from '../assets';
import { GageSprite } from './gage-sprite';
import { PenguinSprite } from './penguin-sprite';

interface RisingUpBall {
  readonly targetRow: number;
  readonly targetCol: number;
  readonly startX: number;
  readonly startY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly color: BubbleColor;
  delay: number;
  sprite: Sprite | null;
}

/** Vue Canvas d'un plateau de joueur (grille, lanceur, bulles, effets, fin de partie). */
export class BoardView {
  readonly gage: GageSprite;
  readonly penguin: PenguinSprite;

  private readonly position: BoardPosition;
  private readonly mini: boolean;
  private readonly engine: Engine;
  private readonly grid: (Sprite | null)[][];
  private readonly launcher: Sprite;
  private readonly compressor: Sprite | null;
  private readonly textCanvas: HTMLCanvasElement;

  private launchBall: Sprite | null = null;
  private nextBall: Sprite | null = null;
  private futureBall: Sprite | null = null;

  private readonly falling: Sprite[] = [];
  private readonly fallingSpeed: PixelPoint[] = [];
  private readonly upBalls: RisingUpBall[] = [];

  private chainSprite: Sprite | null = null;
  private chainSource: PixelPoint | null = null;
  private chainTarget: PixelPoint | null = null;
  private chainAngle = 0;

  private hurrySprite: Sprite | null = null;
  private lostCursor: { row: number; col: number } | null = null;
  private panel: Sprite | null = null;
  private nextText: Sprite | null = null;
  private panelIdx = 0;

  constructor(state: GameState, engine: Engine) {
    this.position = state.position;
    this.mini = state.mini;
    this.engine = engine;

    this.textCanvas = this.createContinueBanner();

    this.grid = Array.from({ length: GRID_ROWS }, () =>
      Array.from<Sprite | null>({ length: GRID_COLS }).fill(null),
    );

    const pattern = state.pattern;
    for (let row = 0; row < GRID_ROWS && row < pattern.length; row++) {
      const line = pattern[row];
      const targetRow = this.grid[row];
      if (!line || !targetRow) continue;

      const offset = (row % 2 === 0 ? 0 : BUBBLE_HALF) >> (this.mini ? 1 : 0);
      const colStep = this.mini ? MINI_BUBBLE_COL_WIDTH : BUBBLE_DIAMETER;
      const rowStep = this.mini ? MINI_BUBBLE_ROW_HEIGHT : BUBBLE_ROW_HEIGHT;

      for (let col = 0; col < GRID_COLS && col < line.length; col++) {
        const color = parseCellValue(line[col]);
        if (color !== 0) {
          targetRow[col] = this.engine.addSprite(
            new Sprite(
              this.engine.getImage(getBubbleImagePath(color, this.mini)),
              this.position.x + col * colStep + offset,
              this.position.y + row * rowStep,
              1,
            ),
          );
        }
      }
    }

    if (this.mini) {
      this.launcher = this.engine.addSprite(
        new Sprite(
          this.engine.getImage('/game/images/shooter-mini.png'),
          state.position.x + 39,
          state.position.y + 161,
          2,
        ),
      );
    } else {
      this.launcher = this.engine.addSprite(
        new Sprite(
          this.engine.getImage('/game/images/shooter.png'),
          state.position.x + 78,
          state.position.y + 322,
          2,
        ),
      );
    }

    this.compressor = state.useCompressor
      ? this.engine.addSprite(
          new Sprite(
            this.engine.getImage('/game/images/compressor_main.png'),
            state.position.x + 2,
            state.position.y - 51,
            1,
          ),
        )
      : null;

    this.gage = new GageSprite(this.engine, this.position, this.mini);
    this.penguin = new PenguinSprite(
      this.engine,
      this.position,
      this.mini,
      this.position.gage === 'right',
    );
  }

  private createContinueBanner(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = '20px arial';
      const text = 'Appuyer sur [Espace] pour continuer';
      const posX = (CANVAS_WIDTH - ctx.measureText(text).width) / 2;
      ctx.fillStyle = 'black';
      ctx.fillText(text, posX + 2, 32);
      ctx.fillStyle = 'white';
      ctx.fillText(text, posX, 30);
    }
    return canvas;
  }

  private createBubbleSprite(color: BubbleColor, x: number, y: number, index = 1): Sprite {
    return this.engine.addSprite(
      new Sprite(this.engine.getImage(getBubbleImagePath(color, this.mini)), x, y, index),
    );
  }

  private localBallPosition(ball: Ball): PixelPoint {
    return {
      x: this.position.x + (this.mini ? ball.x >> 1 : ball.x),
      y: this.position.y + (this.mini ? ball.y >> 1 : ball.y),
    };
  }

  newLaunchBall(ball: Ball): void {
    const pos = this.localBallPosition(ball);
    this.launchBall = this.createBubbleSprite(ball.color, pos.x, pos.y, 1);
  }

  newNextBall(ball: Ball): void {
    const pos = this.localBallPosition(ball);
    this.nextBall = this.createBubbleSprite(ball.color, pos.x, pos.y, 1);
  }

  newFutureBall(ball: Ball): void {
    const pos = this.localBallPosition(ball);
    this.futureBall = this.createBubbleSprite(ball.color, pos.x, pos.y, 1);
  }

  moveLaunchBall(ball: Ball): void {
    if (!this.launchBall) return;
    const pos = this.localBallPosition(ball);
    this.launchBall.moveTo(pos.x, pos.y);
  }

  moveNextBall(ball: Ball): void {
    if (!this.nextBall) return;
    const pos = this.localBallPosition(ball);
    this.nextBall.moveTo(pos.x, pos.y);
  }

  switchBalls(): void {
    this.launchBall = this.nextBall;
    this.nextBall = this.futureBall;
    this.futureBall = null;
  }

  turnLauncher(angleDeg: number): void {
    this.launcher.rotate((angleDeg * Math.PI) / 180);
  }

  pinBall(cell: GridCell): void {
    const row = this.grid[cell.row];
    if (row) {
      row[cell.col] = this.launchBall;
    }
    this.launchBall = null;
  }

  addUpBall(
    targetRow: number,
    targetCol: number,
    sourceIndex: number,
    color: BubbleColor,
    gridOdd: boolean,
    delay: number,
  ): void {
    const offset = isOddRow(targetRow, gridOdd)
      ? this.mini
        ? MINI_BUBBLE_HALF
        : BUBBLE_HALF
      : 0;
    const colStep = this.mini ? MINI_BUBBLE_COL_WIDTH : BUBBLE_DIAMETER;
    const rowStep = this.mini ? MINI_BUBBLE_ROW_HEIGHT : BUBBLE_ROW_HEIGHT;

    this.upBalls.push({
      targetRow,
      targetCol,
      startX: this.position.x + sourceIndex * colStep,
      startY: this.mini ? 200 : 400,
      targetX: this.position.x + targetCol * colStep + offset,
      targetY: this.position.y + targetRow * rowStep,
      color,
      delay,
      sprite: null,
    });
  }

  moveUpBalls(): boolean {
    for (let i = 0; i < this.upBalls.length; i++) {
      const current = this.upBalls[i];
      if (!current) continue;

      if (current.sprite) {
        current.sprite.move(0, -30);
        if (current.sprite.getY() < current.targetY) {
          current.sprite.moveTo(current.targetX, current.targetY);
          this.upBalls.splice(i, 1);
          i--;
        }
      } else {
        current.delay--;
        if (current.delay <= 0) {
          current.sprite = this.createBubbleSprite(current.color, current.startX, current.startY, 1);
          const row = this.grid[current.targetRow];
          if (row) {
            row[current.targetCol] = current.sprite;
          }
        }
      }
    }

    return this.upBalls.length === 0;
  }

  clear(markGrid: MarkGrid): void {
    let idx = 2;
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
        const gridRow = this.grid[row];
        const sprite = gridRow?.[col];
        if (gridRow && sprite && (markGrid[row]?.[col] ?? 0) !== 1) {
          sprite.setIndex(idx);
          idx++;
          this.falling.push(sprite);
          this.fallingSpeed.push({ x: (Math.random() - 0.5) * 4, y: -6 });
          gridRow[col] = null;
        }
      }
    }
  }

  fall(): void {
    for (let i = 0; i < this.falling.length; i++) {
      const sprite = this.falling[i];
      const speed = this.fallingSpeed[i];
      if (!sprite || !speed) continue;

      speed.y += 0.5;
      sprite.move(speed.x, speed.y);

      if (sprite.y > CANVAS_HEIGHT) {
        sprite.remove();
        this.falling.splice(i, 1);
        this.fallingSpeed.splice(i, 1);
        i--;
      }
    }
  }

  setChain(sourceCell: GridCell, targetCell: GridCell, state: PhysicsState): void {
    const srcRow = this.grid[sourceCell.row];
    const sprite = srcRow?.[sourceCell.col] ?? null;
    if (srcRow) {
      srcRow[sourceCell.col] = null;
    }

    this.chainSprite = sprite;
    this.chainSource = cellToPixel(sourceCell, state);
    this.chainTarget = cellToPixel(targetCell, state);
    this.chainAngle = 0;
    this.launchBall = sprite;
  }

  moveChain(): boolean {
    if (!this.chainSprite || !this.chainSource || !this.chainTarget) {
      return true;
    }

    this.chainAngle += 4;
    const angle = (this.chainAngle * Math.PI) / 180;
    const midX = (this.chainSource.x + this.chainTarget.x) / 2;
    const halfSpanX = (this.chainSource.x - this.chainTarget.x) / 2;
    const rawX = midX + halfSpanX * Math.cos(angle);
    const rawY =
      this.chainAngle < 90
        ? this.chainSource.y + 200 * Math.sin(angle)
        : this.chainTarget.y + (this.chainSource.y - this.chainTarget.y + 200) * Math.sin(angle);

    this.chainSprite.moveTo(
      this.position.x + (this.mini ? rawX / 2 : rawX),
      this.position.y + (this.mini ? rawY / 2 : rawY),
    );

    if (this.chainAngle >= 180) {
      this.chainAngle = 0;
      this.chainSprite = null;
      this.chainSource = null;
      this.chainTarget = null;
      return true;
    }

    return false;
  }

  moveDown(newLine: string | null): void {
    const dy = this.mini ? MINI_BUBBLE_ROW_HEIGHT : BUBBLE_ROW_HEIGHT;
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
        this.grid[row]?.[col]?.move(0, dy);
      }
    }

    const popped = this.grid.pop();
    if (popped) {
      for (let col = 0; col < popped.length; col++) {
        popped[col]?.remove();
        popped[col] = null;
      }
      this.grid.unshift(popped);
    }

    if (newLine !== null) {
      const colStep = this.mini ? MINI_BUBBLE_COL_WIDTH : BUBBLE_DIAMETER;
      const offset =
        newLine.length === GRID_COLS
          ? 0
          : this.mini
            ? MINI_BUBBLE_HALF
            : BUBBLE_HALF;
      const topRow = this.grid[0];
      if (topRow) {
        for (let col = 0; col < GRID_COLS && col < newLine.length; col++) {
          const color = parseCellValue(newLine[col]);
          if (color !== 0) {
            topRow[col] = this.createBubbleSprite(
              color,
              this.position.x + col * colStep + offset,
              this.position.y,
              1,
            );
          }
        }
      }
    } else if (this.compressor) {
      this.engine.addSprite(
        new Sprite(
          this.engine.getImage('/game/images/compressor_ext.png'),
          this.compressor.x + 32,
          this.compressor.y + 2,
          1,
        ),
      );
      this.compressor.move(0, BUBBLE_ROW_HEIGHT);
    }
  }

  hasHurry(): boolean {
    return this.hurrySprite !== null;
  }

  blinkHurry(): void {
    if (this.hurrySprite) {
      this.hurrySprite.remove();
      this.hurrySprite = null;
    } else {
      this.hurrySprite = this.engine.addSprite(
        new Sprite(
          this.engine.getImage('/game/images/hurry_p1.png'),
          this.position.x + 5,
          this.position.y + 126,
          8,
        ),
      );
    }
  }

  removeHurry(): void {
    if (this.hurrySprite) {
      this.hurrySprite.remove();
      this.hurrySprite = null;
    }
  }

  showLost(solo: boolean): void {
    if (this.lostCursor) {
      let found = this.lostCursor.row >= GRID_VISIBLE_ROWS;
      while (!found) {
        this.lostCursor.col++;
        if (this.lostCursor.col >= GRID_COLS) {
          this.lostCursor.row++;
          this.lostCursor.col = 0;
          if (this.lostCursor.row >= GRID_VISIBLE_ROWS) {
            break;
          }
        }

        const sprite = this.grid[this.lostCursor.row]?.[this.lostCursor.col];
        if (sprite) {
          found = true;
          const imgPath = this.mini
            ? '/game/images/bubble_lose-mini.png'
            : '/game/images/bubble_lose.png';
          this.engine.addSprite(
            new Sprite(
              this.engine.getImage(imgPath),
              sprite.x - 1,
              sprite.y - 1,
              2 + this.lostCursor.row * GRID_COLS + this.lostCursor.col,
            ),
          );
        }
      }
    } else {
      this.lostCursor = { row: 0, col: -1 };
    }

    if (solo) {
      if (this.panelIdx <= 100) {
        if (!this.panel) {
          this.panel = this.engine.addSprite(
            new Sprite(this.engine.getImage('/game/images/lose_panel.png'), 160, 160, 100),
          );
        }
        this.animatePanelZoom();
      }
      this.animateContinueText();
      this.panelIdx++;
    }
  }

  showWon(winnerName: string): void {
    if (!this.panel) {
      this.removeHurry();

      const panelCanvas = document.createElement('canvas');
      panelCanvas.width = 329;
      panelCanvas.height = 159;
      const ctx = panelCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(this.engine.getImage('/game/images/win_panel.png'), 0, 0);
        ctx.font = '20px arial';
        const posX = 111 + (196 - ctx.measureText(winnerName).width) / 2;
        ctx.fillStyle = 'black';
        ctx.fillText(winnerName, posX + 2, 130);
        ctx.fillStyle = 'white';
        ctx.fillText(winnerName, posX, 128);
      }

      this.panel = this.engine.addSprite(new Sprite(panelCanvas, 160, 160, 100));
    }

    if (this.panelIdx <= 100) {
      this.animatePanelZoom();
    }
    this.animateContinueText();
    this.panelIdx++;
  }

  private animatePanelZoom(): void {
    if (!this.panel) return;
    if (this.panelIdx === 100) {
      this.panel.resetZoom();
      return;
    }
    const val = (this.panelIdx / 200) * Math.PI;
    const zoom = 1 - (Math.cos(val + Math.PI / 2) + 1) * Math.sin(12 * val + Math.PI / 2);
    this.panel.setZoom(zoom);
  }

  private animateContinueText(): void {
    if (this.panelIdx < 60) {
      return;
    }
    if ((this.panelIdx + 20) % 40 === 0) {
      this.nextText = this.engine.addSprite(new Sprite(this.textCanvas, 0, 320, 110));
    } else if (this.panelIdx % 40 === 0 && this.nextText) {
      this.nextText.remove();
      this.nextText = null;
    }
  }

  isGameOver(): boolean {
    return this.panelIdx > 60;
  }
}
