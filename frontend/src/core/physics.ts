import {
  BALL_SPEED,
  BOARD_MAX_BALL_X,
  BUBBLE_DIAMETER,
  BUBBLE_HALF,
  BUBBLE_ROW_HEIGHT,
  COLLISION_DISTANCE_SQ,
  GRID_COLS,
  GRID_ROWS,
} from './constants';
import { getCell, isOddRow, setCell } from './grid';
import type {
  Ball,
  BubbleGrid,
  GridCell,
  PhysicsState,
  PixelPoint,
} from './types';

/** Test de collision circulaire entre deux bulles (diamètre 32, seuil 28). */
export function collideBubbles(x1: number, y1: number, x2: number, y2: number): boolean {
  const dx = x1 - x2;
  const dy = y1 - y2;
  if (Math.abs(dx) > BUBBLE_DIAMETER || Math.abs(dy) > BUBBLE_DIAMETER) {
    return false;
  }
  return dx * dx + dy * dy < COLLISION_DISTANCE_SQ;
}

/** Convertit une position en pixels en cellule logique la plus proche. */
export function snapToCell(x: number, y: number, state: PhysicsState): GridCell {
  let row = Math.floor(y / BUBBLE_ROW_HEIGHT);
  if (y - BUBBLE_ROW_HEIGHT * row > BUBBLE_HALF) {
    row++;
  }
  row = Math.max(0, Math.min(GRID_ROWS - 1, row));

  const offset = isOddRow(row, state.odd) ? BUBBLE_HALF : 0;
  let col = Math.max(0, x - offset) >> 5;
  if (x - (col << 5) - offset > BUBBLE_HALF) {
    col++;
  }
  col = Math.max(0, Math.min(GRID_COLS - 1, col));

  return { row, col };
}

/** Convertit une cellule logique en coordonnées pixels dans le plateau (taille normale). */
export function cellToPixel(cell: GridCell, state: PhysicsState): PixelPoint {
  const y = cell.row * BUBBLE_ROW_HEIGHT;
  const x = (cell.col << 5) + (isOddRow(cell.row, state.odd) ? BUBBLE_HALF : 0);
  return { x, y };
}

/** Fixe une bulle dans la grille et met à jour ses coordonnées alignées. */
export function pinBallToGrid(
  grid: BubbleGrid,
  ball: Ball,
  state: PhysicsState,
): GridCell {
  const cell = snapToCell(ball.x, ball.y, state);
  const offset = isOddRow(cell.row, state.odd) ? BUBBLE_HALF : 0;
  setCell(grid, cell.row, cell.col, ball.color);
  ball.x = (cell.col << 5) + offset;
  ball.y = cell.row * BUBBLE_ROW_HEIGHT;
  return cell;
}

export interface MoveStepResult {
  readonly rebounded: boolean;
  readonly pinnedCell: GridCell | null;
}

/** Avance une bulle d'un sous-pas physique, gère rebonds et collisions. */
export function stepBall(
  grid: BubbleGrid,
  ball: Ball,
  velocity: PixelPoint,
  state: PhysicsState,
): MoveStepResult {
  let rebounded = false;

  ball.x += velocity.x;
  ball.y += velocity.y;

  if (ball.x < 0) {
    ball.x = -ball.x;
    velocity.x = -velocity.x;
    rebounded = true;
  } else if (ball.x > BOARD_MAX_BALL_X) {
    ball.x = BOARD_MAX_BALL_X * 2 - ball.x;
    velocity.x = -velocity.x;
    rebounded = true;
  }

  // Bord supérieur (compresseur)
  if (ball.y < BUBBLE_ROW_HEIGHT * state.compressorPosition) {
    return { rebounded, pinnedCell: pinBallToGrid(grid, ball, state) };
  }

  // Collision avec les 2 lignes voisines
  let row = Math.floor(ball.y / BUBBLE_ROW_HEIGHT);
  let offset = isOddRow(row, state.odd) ? BUBBLE_HALF : 0;

  for (let i = 0; i < 2; i++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (
        getCell(grid, row, col) > 0 &&
        collideBubbles(ball.x, ball.y, col * BUBBLE_DIAMETER + offset, row * BUBBLE_ROW_HEIGHT)
      ) {
        return { rebounded, pinnedCell: pinBallToGrid(grid, ball, state) };
      }
    }
    row++;
    offset = BUBBLE_HALF - offset;
  }

  return { rebounded, pinnedCell: null };
}

/** Simule la trajectoire complète d'une bulle tirée à l'angle donné (utilisé par l'IA). */
export function simulateShot(
  grid: BubbleGrid,
  startX: number,
  startY: number,
  angleDeg: number,
  state: PhysicsState,
): GridCell {
  let bx = startX;
  let by = startY;

  const rad = ((angleDeg - 90) * Math.PI) / 180;
  let mx = BALL_SPEED * Math.cos(rad);
  const my = BALL_SPEED * Math.sin(rad);

  // Garde-fou pour éviter toute boucle infinie sur un angle quasi-horizontal
  for (let step = 0; step < 500; step++) {
    bx += mx;
    by += my;

    if (bx < 0) {
      bx = -bx;
      mx = -mx;
    } else if (bx > BOARD_MAX_BALL_X) {
      bx = BOARD_MAX_BALL_X * 2 - bx;
      mx = -mx;
    }

    if (by < BUBBLE_ROW_HEIGHT * state.compressorPosition) {
      return snapToCell(bx, by, state);
    }

    let row = Math.floor(by / BUBBLE_ROW_HEIGHT);
    let offset = isOddRow(row, state.odd) ? BUBBLE_HALF : 0;

    for (let i = 0; i < 2; i++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (
          getCell(grid, row, col) > 0 &&
          collideBubbles(bx, by, col * BUBBLE_DIAMETER + offset, row * BUBBLE_ROW_HEIGHT)
        ) {
          return snapToCell(bx, by, state);
        }
      }
      row++;
      offset = BUBBLE_HALF - offset;
    }
  }

  return snapToCell(bx, by, state);
}
