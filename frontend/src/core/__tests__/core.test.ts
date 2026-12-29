import { describe, expect, it } from 'vitest';
import { LAUNCH_BALL_X, LAUNCH_BALL_Y, LOSE_ROW } from '../constants';
import {
  createGridFromPattern,
  generateLocalPattern,
  generateNewLine,
  generateUpLine,
  getCell,
  isGridLost,
  moveGridDown,
  moveGridUp,
} from '../grid';
import { collideBubbles, pinBallToGrid, snapToCell, stepBall } from '../physics';
import {
  clearMarked,
  findBestChainTarget,
  getDetachedByColor,
  markClusters,
  pickNextBubbleColor,
} from '../rules';
import { SOLO_LEVELS } from '../levels';

describe('core/grid', () => {
  it('convertit strictement "0" en 0 (vide) et "1".."8" en BubbleColor', () => {
    const grid = createGridFromPattern(['01234567', '008']);
    expect(getCell(grid, 0, 0)).toBe(0);
    expect(getCell(grid, 0, 1)).toBe(1);
    expect(getCell(grid, 0, 7)).toBe(7);
    expect(getCell(grid, 1, 0)).toBe(0);
    expect(getCell(grid, 1, 2)).toBe(8);
    expect(getCell(grid, 1, 3)).toBe(0);
  });

  it('contient les 100 niveaux solo', () => {
    expect(SOLO_LEVELS).toHaveLength(100);
    for (const level of SOLO_LEVELS) {
      expect(level.length).toBeGreaterThan(0);
    }
  });

  it('ne considère pas une ligne remplie de "0" comme perdue', () => {
    const pattern = Array.from({ length: LOSE_ROW + 1 }, () => '00000000');
    const grid = createGridFromPattern(pattern);
    expect(isGridLost(grid)).toBe(false);

    pattern[LOSE_ROW] = '00030000';
    const lostGrid = createGridFromPattern(pattern);
    expect(isGridLost(lostGrid)).toBe(true);
  });

  it('décale la grille vers le bas et insère une nouvelle ligne parsée', () => {
    const grid = createGridFromPattern(['1111']);
    moveGridDown(grid, '0203');
    expect(getCell(grid, 0, 0)).toBe(0);
    expect(getCell(grid, 0, 1)).toBe(2);
    expect(getCell(grid, 0, 3)).toBe(3);
    expect(getCell(grid, 1, 0)).toBe(1);
  });

  it('insère les bulles malus par le bas avec des coordonnées (row, col) cohérentes', () => {
    const grid = createGridFromPattern(['10000000']);
    const placed = moveGridUp(grid, '20000000', false);
    expect(placed).toEqual([{ targetRow: 1, targetCol: 0, sourceIndex: 0, color: 2 }]);
    expect(getCell(grid, 1, 0)).toBe(2);
  });

  it('génère des patterns et lignes valides', () => {
    const pattern = generateLocalPattern();
    expect(pattern).toHaveLength(5);
    expect(pattern[0]).toHaveLength(8);
    expect(pattern[1]).toHaveLength(7);

    expect(generateNewLine(true)).toHaveLength(8);
    expect(generateNewLine(false)).toHaveLength(7);

    const upLine = generateUpLine(3);
    expect(upLine).toHaveLength(8);
    const nonZero = upLine.split('').filter((c) => c !== '0');
    expect(nonZero).toHaveLength(3);
  });
});

describe('core/physics', () => {
  it('détecte les collisions circulaires avec le seuil historique (d² < 784)', () => {
    expect(collideBubbles(10, 10, 10, 10)).toBe(true);
    expect(collideBubbles(0, 0, 27, 0)).toBe(true);
    expect(collideBubbles(0, 0, 28, 0)).toBe(false);
    expect(collideBubbles(0, 0, 40, 0)).toBe(false);
  });

  it('fait rebondir la bulle sur les bords gauche et droit', () => {
    const grid = createGridFromPattern([]);
    const state = { odd: false, compressorPosition: 0 };

    const ballLeft = { x: 2, y: 200, color: 1 as const };
    const velLeft = { x: -5, y: -2 };
    const resLeft = stepBall(grid, ballLeft, velLeft, state);
    expect(resLeft.rebounded).toBe(true);
    expect(ballLeft.x).toBe(3);
    expect(velLeft.x).toBe(5);

    const ballRight = { x: 222, y: 200, color: 1 as const };
    const velRight = { x: 5, y: -2 };
    const resRight = stepBall(grid, ballRight, velRight, state);
    expect(resRight.rebounded).toBe(true);
    expect(ballRight.x).toBe(221);
    expect(velRight.x).toBe(-5);
  });

  it('accroche la bulle au compresseur', () => {
    const grid = createGridFromPattern([]);
    const state = { odd: false, compressorPosition: 2 };
    const ball = { x: 64, y: 58, color: 4 as const };
    const vel = { x: 0, y: -5 };

    const res = stepBall(grid, ball, vel, state);
    expect(res.pinnedCell).not.toBeNull();
    expect(getCell(grid, res.pinnedCell?.row ?? 0, res.pinnedCell?.col ?? 0)).toBe(4);
  });

  it('aligne une bulle sur la grille hexagonale selon la parité', () => {
    const grid = createGridFromPattern([]);
    const ball = { x: 48, y: 28, color: 2 as const };
    const cell = pinBallToGrid(grid, ball, { odd: false, compressorPosition: 0 });
    expect(cell).toEqual({ row: 1, col: 1 });
    expect(ball.x).toBe(48);
    expect(ball.y).toBe(28);
    expect(snapToCell(LAUNCH_BALL_X, LAUNCH_BALL_Y, { odd: false, compressorPosition: 0 }).row).toBe(13);
  });
});

describe('core/rules', () => {
  it('détecte un groupe de 3 bulles et les bulles détachées', () => {
    const grid = createGridFromPattern(['111', '02']);
    const state = { odd: false, compressorPosition: 0 };

    const marks = markClusters(grid, { row: 0, col: 0 }, 1, state);
    expect(marks).not.toBeNull();
    if (!marks) return;

    const detached = getDetachedByColor(grid, marks);
    expect(detached?.[2]).toEqual({ row: 1, col: 1 });

    const removed = clearMarked(grid, marks);
    expect(removed).toBe(4);
    expect(getCell(grid, 0, 0)).toBe(0);
    expect(getCell(grid, 1, 1)).toBe(0);
  });

  it('retourne null si moins de 3 bulles connectées', () => {
    const grid = createGridFromPattern(['112']);
    const marks = markClusters(grid, { row: 0, col: 0 }, 1, { odd: false, compressorPosition: 0 });
    expect(marks).toBeNull();
  });

  it('trouve une réaction en chaîne valide', () => {
    const grid = createGridFromPattern(['220', '000']);
    const target = findBestChainTarget(
      grid,
      { 2: { row: 1, col: 0 } },
      { odd: false, compressorPosition: 0 },
    );
    expect(target).not.toBeNull();
    expect(target?.color).toBe(2);
  });

  it('ne retourne que des couleurs présentes en mode solo et null si grille vide', () => {
    const empty = createGridFromPattern([]);
    expect(pickNextBubbleColor(empty, true)).toBeNull();

    const only5 = createGridFromPattern(['050505']);
    for (let i = 0; i < 10; i++) {
      expect(pickNextBubbleColor(only5, true)).toBe(5);
    }
  });
});
