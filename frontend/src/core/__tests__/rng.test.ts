import { describe, expect, it } from 'vitest';
import { generateNewLine } from '../grid';
import {
  createSeededRng,
  deriveRngStream,
  generateSeed,
  isValidSeed,
  MAX_UINT32_SEED,
  RNG_STREAM_NEW_LINES,
} from '../rng';
import { randomBubbleColor } from '../types';

describe('core/rng', () => {
  it('valide les seeds uint32', () => {
    expect(isValidSeed(0)).toBe(true);
    expect(isValidSeed(42)).toBe(true);
    expect(isValidSeed(MAX_UINT32_SEED)).toBe(true);

    expect(isValidSeed(-1)).toBe(false);
    expect(isValidSeed(MAX_UINT32_SEED + 1)).toBe(false);
    expect(isValidSeed(1.5)).toBe(false);
    expect(isValidSeed(Number.NaN)).toBe(false);
    expect(isValidSeed(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidSeed('42')).toBe(false);
    expect(isValidSeed(null)).toBe(false);
    expect(isValidSeed(undefined)).toBe(false);
  });

  it('génère des seeds uint32 valides', () => {
    for (let i = 0; i < 20; i++) {
      expect(isValidSeed(generateSeed())).toBe(true);
    }
  });

  it('produit une séquence strictement déterministe pour une même seed', () => {
    const rngA = createSeededRng(123456789);
    const rngB = createSeededRng(123456789);

    const seqA = Array.from({ length: 50 }, () => randomBubbleColor(rngA));
    const seqB = Array.from({ length: 50 }, () => randomBubbleColor(rngB));

    expect(seqA).toEqual(seqB);
    expect(seqA.every((c) => c >= 1 && c <= 8)).toBe(true);
    // Doit couvrir les 8 couleurs sur un échantillon suffisant
    const sample = createSeededRng(987654321);
    const seen = new Set(Array.from({ length: 200 }, () => randomBubbleColor(sample)));
    expect(seen.size).toBe(8);
  });

  it('produit des séquences différentes pour des seeds différentes', () => {
    const rngA = createSeededRng(1);
    const rngB = createSeededRng(2);

    const seqA = Array.from({ length: 20 }, () => randomBubbleColor(rngA));
    const seqB = Array.from({ length: 20 }, () => randomBubbleColor(rngB));

    expect(seqA).not.toEqual(seqB);
  });

  it('sépare le flux des billes et le flux dérivé des nouvelles lignes', () => {
    const seed = 0xdead_beef;
    const refBallRng = createSeededRng(seed);
    const expectedBalls = Array.from({ length: 16 }, () => randomBubbleColor(refBallRng));

    const playerABallRng = createSeededRng(seed);
    const playerANewLineRng = deriveRngStream(seed, RNG_STREAM_NEW_LINES);

    const playerBBallRng = createSeededRng(seed);
    const playerBNewLineRng = deriveRngStream(seed, RNG_STREAM_NEW_LINES);

    // Joueur A consomme des newLine entre ses tirs ; Joueur B non
    const ballsA: number[] = [];
    const linesA: string[] = [];
    for (let i = 0; i < 16; i++) {
      ballsA.push(randomBubbleColor(playerABallRng));
      if (i === 7 || i === 15) {
        linesA.push(generateNewLine(i === 15, playerANewLineRng));
      }
    }

    const ballsB = Array.from({ length: 16 }, () => randomBubbleColor(playerBBallRng));
    const linesB = [
      generateNewLine(false, playerBNewLineRng),
      generateNewLine(true, playerBNewLineRng),
    ];

    expect(ballsA).toEqual(expectedBalls);
    expect(ballsB).toEqual(expectedBalls);
    expect(linesA).toEqual(linesB);
    expect(linesA[0]).toMatch(/^[1-8]{7}$/);
    expect(linesA[1]).toMatch(/^[1-8]{8}$/);
  });
});
