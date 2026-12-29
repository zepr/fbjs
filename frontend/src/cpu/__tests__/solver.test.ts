import { describe, expect, it } from 'vitest';
import { LAUNCH_BALL_X, LAUNCH_BALL_Y } from '../../core/constants';
import { createGridFromPattern } from '../../core/grid';
import { computeBestShot } from '../solver';

describe('cpu/solver', () => {
  it('choisit un angle valide (y compris 0° pour un tir tout droit)', () => {
    const grid = createGridFromPattern(['00011000']);
    const direction = computeBestShot({
      token: 'cpu-1',
      ball: { x: LAUNCH_BALL_X, y: LAUNCH_BALL_Y, color: 1 },
      state: { odd: false, compressorPosition: 0 },
      grid,
    });

    expect(direction).toBeGreaterThanOrEqual(-87);
    expect(direction).toBeLessThanOrEqual(87);
    expect(Math.abs(direction % 3)).toBe(0);
    expect(Math.abs(direction)).toBeLessThanOrEqual(15);
  });

  it('retourne une direction valide sur une grille vide', () => {
    const grid = createGridFromPattern([]);
    const direction = computeBestShot({
      token: 'cpu-2',
      ball: { x: LAUNCH_BALL_X, y: LAUNCH_BALL_Y, color: 3 },
      state: { odd: false, compressorPosition: 0 },
      grid,
    });

    expect(direction).toBeGreaterThanOrEqual(-87);
    expect(direction).toBeLessThanOrEqual(87);
    expect(Math.abs(direction % 3)).toBe(0);
  });
});
