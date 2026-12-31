import {
  CPU_ANGLE_COUNT,
  CPU_GRID_POINTS_EVEN,
  CPU_GRID_POINTS_ODD,
  CPU_POINTS_DETACHED,
  CPU_POINTS_SAME_COLOR,
  GRID_COLS,
  GRID_ROWS,
  GRID_VISIBLE_ROWS,
  LAUNCHER_ANGLE_STEP,
  MIN_LAUNCHER_ANGLE,
} from '../core/constants';
import { createEmptyMarkGrid, getCell, isOddRow, setCell } from '../core/grid';
import { simulateShot } from '../core/physics';
import { countColor } from '../core/rules';
import type { BubbleGrid, MarkGrid } from '../core/types';
import type { CpuComputeRequest } from './types';

function countEvaluationPoints(grid: BubbleGrid, markGrid: MarkGrid): number {
  let count = 0;

  for (let row = 0; row < GRID_VISIBLE_ROWS; row++) {
    const gridRow = grid[row];
    const markRow = markGrid[row];
    if (!gridRow || !markRow) continue;

    for (let col = 0; col < gridRow.length; col++) {
      if ((gridRow[col] ?? 0) > 0) {
        switch (markRow[col]) {
          case 0:
            count += CPU_POINTS_DETACHED;
            break;
          case 2:
            count += CPU_POINTS_SAME_COLOR;
            break;
          default:
            break;
        }
      }
    }
  }

  return count;
}

/**
 * Calcule la meilleure direction de tir pour l'IA en évaluant les 59 angles (-87° à +87° par pas de 3°).
 * Corrige le bug historique qui ignorait l'angle 0° (`if (gridOut[j][i])`).
 */
export function computeBestShot(request: CpuComputeRequest): number {
  const { ball, grid, state } = request;

  // undefined signifie aucune trajectoire atteignant cette cellule (contrairement à 0° valide)
  const targetAngles: (number | undefined)[][] = Array.from({ length: GRID_ROWS }, () =>
    Array.from<number | undefined>({ length: GRID_COLS }).fill(undefined),
  );

  let rightDir = false;
  let dir = MIN_LAUNCHER_ANGLE;

  for (let i = 0; i < CPU_ANGLE_COUNT; i++) {
    const normalizedDir = dir === 0 ? 0 : dir;
    const pin = simulateShot(grid, ball.x, ball.y, normalizedDir, state);
    const targetRow = targetAngles[pin.row];
    if (targetRow) {
      targetRow[pin.col] = normalizedDir;
    }

    dir = -dir;
    if (rightDir) {
      dir += LAUNCHER_ANGLE_STEP;
    }
    rightDir = !rightDir;
  }

  let bestDir = 0;
  let bestVal = -1;

  let odd = state.odd;
  const staticGrid = state.odd ? CPU_GRID_POINTS_ODD : CPU_GRID_POINTS_EVEN;

  for (let row = 0; row < GRID_ROWS; row++) {
    const angleRow = targetAngles[row];
    if (!angleRow) continue;

    for (let col = 0; col < GRID_COLS; col++) {
      const candidateDir = angleRow[col];
      if (candidateDir === undefined) {
        continue;
      }

      let val = staticGrid[row]?.[col] ?? 0;

      const markGrid = createEmptyMarkGrid();
      const previous = getCell(grid, row, col);
      setCell(grid, row, col, ball.color);

      const dyn = countColor(grid, col, row, odd, ball.color, markGrid);
      if (dyn < 3) {
        val += dyn * CPU_POINTS_SAME_COLOR;
      } else {
        const topOdd = isOddRow(state.compressorPosition, state.odd);
        for (let k = 0; k < GRID_COLS; k++) {
          if (getCell(grid, state.compressorPosition, k) > 0) {
            countColor(grid, k, state.compressorPosition, topOdd, -1, markGrid);
          }
        }
        val += countEvaluationPoints(grid, markGrid);
      }

      setCell(grid, row, col, previous);

      if (val >= bestVal) {
        bestVal = val;
        bestDir = candidateDir;
      }
    }

    odd = !odd;
  }

  return bestDir;
}
