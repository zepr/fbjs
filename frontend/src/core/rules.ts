import { GRID_COLS, GRID_VISIBLE_ROWS } from './constants';
import {
  createEmptyMarkGrid,
  getCell,
  isOddRow,
  setCell,
} from './grid';
import type { RngFn } from './rng';
import type {
  BubbleColor,
  BubbleGrid,
  ChainTarget,
  GridCell,
  MarkGrid,
  PhysicsState,
} from './types';
import { randomBubbleColor } from './types';

/**
 * Compte récursivement les bulles connexes de même couleur (ou toutes si color === -1).
 * Marque à 2 les bulles d'un groupe de couleur, à 1 les bulles attachées au plafond.
 */
export function countColor(
  grid: BubbleGrid,
  col: number,
  row: number,
  odd: boolean,
  color: BubbleColor | -1,
  markGrid: MarkGrid,
): number {
  if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_VISIBLE_ROWS) {
    return 0;
  }

  const markRow = markGrid[row];
  if (!markRow || (markRow[col] ?? 0) !== 0) {
    return 0;
  }

  const cellVal = getCell(grid, row, col);
  const matches = color === -1 ? cellVal > 0 : cellVal === color;
  if (!matches) {
    return 0;
  }

  markRow[col] = color === -1 ? 1 : 2;
  let count = 1;

  count += countColor(grid, col - 1, row, odd, color, markGrid);
  count += countColor(grid, col + 1, row, odd, color, markGrid);

  count += countColor(grid, col, row - 1, !odd, color, markGrid);
  count += countColor(grid, col, row + 1, !odd, color, markGrid);

  if (odd) {
    count += countColor(grid, col + 1, row - 1, !odd, color, markGrid);
    count += countColor(grid, col + 1, row + 1, !odd, color, markGrid);
  } else {
    count += countColor(grid, col - 1, row - 1, !odd, color, markGrid);
    count += countColor(grid, col - 1, row + 1, !odd, color, markGrid);
  }

  return count;
}

/**
 * Si le groupe fixé contient au moins 3 bulles de même couleur, retourne la grille de marquage :
 * 2 = groupe explosé, 1 = bulle encore attachée au plafond, 0 = bulle détachée.
 */
export function markClusters(
  grid: BubbleGrid,
  fixed: GridCell,
  color: BubbleColor,
  state: PhysicsState,
): MarkGrid | null {
  const markGrid = createEmptyMarkGrid();

  const fixedOdd = isOddRow(fixed.row, state.odd);
  const count = countColor(grid, fixed.col, fixed.row, fixedOdd, color, markGrid);

  if (count < 3) {
    return null;
  }

  const topOdd = isOddRow(state.compressorPosition, state.odd);
  for (let col = 0; col < GRID_COLS; col++) {
    if (getCell(grid, state.compressorPosition, col) > 0) {
      countColor(grid, col, state.compressorPosition, topOdd, -1, markGrid);
    }
  }

  return markGrid;
}

/** Supprime les bulles explosées et détachées ; retourne leur nombre. */
export function clearMarked(grid: BubbleGrid, markGrid: MarkGrid): number {
  let count = 0;
  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
      if (getCell(grid, row, col) > 0 && (markGrid[row]?.[col] ?? 0) !== 1) {
        setCell(grid, row, col, 0);
        count++;
      }
    }
  }
  return count;
}

/** Compte combien de bulles seraient supprimées selon une grille de marquage. */
export function countRemovable(
  grid: BubbleGrid,
  markGrid: MarkGrid,
  state: PhysicsState,
): number {
  let count = 0;
  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = state.compressorPosition; row < GRID_VISIBLE_ROWS; row++) {
      if (getCell(grid, row, col) > 0 && (markGrid[row]?.[col] ?? 0) !== 1) {
        count++;
      }
    }
  }
  return count;
}

/** Retourne un représentant (cellule source) pour chaque couleur parmi les bulles détachées. */
export function getDetachedByColor(
  grid: BubbleGrid,
  markGrid: MarkGrid,
): Partial<Record<BubbleColor, GridCell>> | null {
  let detached: Partial<Record<BubbleColor, GridCell>> | null = null;

  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
      const color = getCell(grid, row, col);
      if (color !== 0 && (markGrid[row]?.[col] ?? 0) === 0) {
        if (detached === null) {
          detached = {};
        }
        detached[color] = { row, col };
      }
    }
  }

  return detached;
}

/** Recherche la meilleure réaction en chaîne possible avec les bulles détachées. */
export function findBestChainTarget(
  grid: BubbleGrid,
  detached: Partial<Record<BubbleColor, GridCell>>,
  state: PhysicsState,
): ChainTarget | null {
  let bestCount = 3;
  let bestTarget: ChainTarget | null = null;

  let odd = isOddRow(state.compressorPosition, state.odd);
  for (let row = state.compressorPosition; row < GRID_VISIBLE_ROWS; row++) {
    const colLimit = odd ? GRID_COLS - 1 : GRID_COLS;
    for (let col = 0; col < colLimit; col++) {
      if (getCell(grid, row, col) === 0) {
        for (let k = 1; k <= 8; k++) {
          const color = k as BubbleColor;
          if (detached[color]) {
            setCell(grid, row, col, color);
            const markGrid = markClusters(grid, { row, col }, color, state);
            if (markGrid) {
              const newCount = countRemovable(grid, markGrid, state);
              if (newCount >= bestCount) {
                bestCount = newCount;
                bestTarget = { row, col, color };
              }
            }
          }
        }
        setCell(grid, row, col, 0);
      }
    }
    odd = !odd;
  }

  return bestTarget;
}

/**
 * Choisit la prochaine couleur de bulle.
 * En mode solo (`onlyExisting = true`), ne tire que parmi les couleurs présentes ; retourne null si la grille est vide.
 */
export function pickNextBubbleColor(
  grid: BubbleGrid,
  onlyExisting: boolean,
  rng: RngFn = Math.random,
): BubbleColor | null {
  if (!onlyExisting) {
    return randomBubbleColor(rng);
  }

  const present = Array.from<boolean>({ length: 9 }).fill(false);
  let hasBubble = false;

  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
      const val = getCell(grid, row, col);
      if (val > 0) {
        present[val] = true;
        hasBubble = true;
      }
    }
  }

  if (!hasBubble) {
    return null;
  }

  let candidate: BubbleColor;
  do {
    candidate = randomBubbleColor(rng);
  } while (!present[candidate]);

  return candidate;
}
