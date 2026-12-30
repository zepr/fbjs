import {
  GRID_COLS,
  GRID_ROWS,
  GRID_VISIBLE_ROWS,
  LOSE_ROW,
} from './constants';
import type { RngFn } from './rng';
import type {
  BubbleColor,
  BubbleGrid,
  CellValue,
  MarkGrid,
  UpBallPlacement,
} from './types';
import { parseCellValue } from './types';

/** Crée une grille vide 18 × 8 initialisée à 0. */
export function createEmptyGrid(): BubbleGrid {
  return Array.from({ length: GRID_ROWS }, () =>
    Array.from<CellValue>({ length: GRID_COLS }).fill(0),
  );
}

/** Crée une grille de marquage vide 18 × 8 initialisée à 0. */
export function createEmptyMarkGrid(): MarkGrid {
  return Array.from({ length: GRID_ROWS }, () =>
    Array.from<0 | 1 | 2>({ length: GRID_COLS }).fill(0),
  );
}

/** Crée une grille logique à partir d'un pattern de chaînes ('0'..'8'). */
export function createGridFromPattern(pattern: readonly string[]): BubbleGrid {
  const grid = createEmptyGrid();
  for (let row = 0; row < GRID_ROWS && row < pattern.length; row++) {
    const line = pattern[row];
    const targetRow = grid[row];
    if (!line || !targetRow) continue;
    for (let col = 0; col < GRID_COLS && col < line.length; col++) {
      targetRow[col] = parseCellValue(line[col]);
    }
  }
  return grid;
}

/** Retourne vrai si la ligne donnée est décalée d'une demi-bulle (impaire). */
export function isOddRow(row: number, gridOdd: boolean): boolean {
  return (row & 1) !== 0 ? !gridOdd : gridOdd;
}

/** Lecture sûre d'une cellule (0 si hors bornes). */
export function getCell(grid: BubbleGrid, row: number, col: number): CellValue {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
    return 0;
  }
  return grid[row]?.[col] ?? 0;
}

/** Écriture sûre d'une cellule (ignorée si hors bornes). */
export function setCell(grid: BubbleGrid, row: number, col: number, value: CellValue): void {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
    return;
  }
  const targetRow = grid[row];
  if (targetRow) {
    targetRow[col] = value;
  }
}

/** Clone profond d'une grille (utile pour l'envoi vers le Web Worker). */
export function cloneGrid(grid: BubbleGrid): BubbleGrid {
  return grid.map((row) => [...row]);
}

/** Détermine si la ligne la plus basse autorisée contient au moins une bulle. */
export function isGridLost(grid: BubbleGrid): boolean {
  const row = grid[LOSE_ROW];
  if (!row) {
    return false;
  }
  for (let col = 0; col < GRID_COLS; col++) {
    if ((row[col] ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

/** Fait descendre toutes les lignes d'un cran ; insère `newLine` en haut si fournie. */
export function moveGridDown(grid: BubbleGrid, newLine: string | null): void {
  if (newLine !== null) {
    const inserted = Array.from<CellValue>({ length: GRID_COLS }).fill(0);
    for (let col = 0; col < GRID_COLS && col < newLine.length; col++) {
      inserted[col] = parseCellValue(newLine[col]);
    }
    grid.unshift(inserted);
    grid.pop();
  } else {
    const last = grid.pop();
    if (last) {
      last.fill(0);
      grid.unshift(last);
    }
  }
}

/**
 * Calcule la ligne et colonne d'atterrissage d'une bulle malus arrivant par le bas.
 * Corrige l'inversion x/y présente dans le `subUp` historique.
 */
function findUpLanding(
  grid: BubbleGrid,
  sourceIndex: number,
  color: BubbleColor,
  gridOdd: boolean,
): UpBallPlacement {
  const oddVal = gridOdd ? 1 : 0;

  for (let row = GRID_VISIBLE_ROWS - 1; row >= 0; row--) {
    if (row % 2 === oddVal) {
      // Ligne non décalée relativement à odd
      if (getCell(grid, row, sourceIndex) > 0) {
        return {
          targetRow: row + 1,
          targetCol: Math.min(sourceIndex, GRID_COLS - 2),
          sourceIndex,
          color,
        };
      }
    } else {
      // Ligne décalée : teste les deux cellules supérieures adjacentes
      const leftCol = Math.max(0, sourceIndex - 1);
      const rightCol = Math.max(0, sourceIndex);
      if (getCell(grid, row, leftCol) > 0 || getCell(grid, row, rightCol) > 0) {
        return {
          targetRow: row + 1,
          targetCol: sourceIndex,
          sourceIndex,
          color,
        };
      }
    }
  }

  return {
    targetRow: 0,
    targetCol: gridOdd ? Math.min(sourceIndex, GRID_COLS - 2) : sourceIndex,
    sourceIndex,
    color,
  };
}

/** Applique une ligne de bulles malus arrivant par le bas et retourne leurs placements. */
export function moveGridUp(
  grid: BubbleGrid,
  line: string,
  gridOdd: boolean,
): UpBallPlacement[] {
  const placements: UpBallPlacement[] = [];

  for (let idx = GRID_COLS - 1; idx >= 0; idx--) {
    const color = parseCellValue(line[idx]);
    if (color !== 0) {
      const placement = findUpLanding(grid, idx, color, gridOdd);
      placements.push(placement);
      setCell(grid, placement.targetRow, placement.targetCol, color);
    }
  }

  return placements;
}

/** Génère un pattern aléatoire de 5 lignes pour le mode local (8, 7, 8, 7, 8). */
export function generateLocalPattern(): string[] {
  const pattern: string[] = [];
  for (let row = 0; row < 5; row++) {
    const len = row % 2 === 0 ? 8 : 7;
    let line = '';
    for (let col = 0; col < len; col++) {
      line += String(Math.floor(Math.random() * 8) + 1);
    }
    pattern.push(line);
  }
  return pattern;
}

/** Génère une nouvelle ligne de descente aléatoire pour le mode multijoueur/local. */
export function generateNewLine(odd: boolean, rng: RngFn = Math.random): string {
  const len = odd ? 8 : 7;
  let line = '';
  for (let i = 0; i < len; i++) {
    line += String(Math.floor(rng() * 8) + 1);
  }
  return line;
}

/** Génère une ligne malus aléatoire contenant `min(count, 8)` bulles. */
export function generateUpLine(count: number): string {
  const up = Math.min(count, GRID_COLS);
  const values = Array.from<number>({ length: GRID_COLS }).fill(0);

  for (let i = 0; i < up; i++) {
    let pos = Math.floor(Math.random() * GRID_COLS);
    while ((values[pos] ?? 0) !== 0) {
      pos = Math.floor(Math.random() * GRID_COLS);
    }
    values[pos] = Math.floor(Math.random() * 8) + 1;
  }

  return values.join('');
}
