/** Fonction RNG compatible avec Math.random() : retourne un nombre dans [0, 1). */
export type RngFn = () => number;

/** Borne supérieure d'une seed uint32 (exacte en number IEEE-754). */
export const MAX_UINT32_SEED = 0xffff_ffff;

/** Sel utilisé pour dériver un flux indépendant destiné aux lignes descendantes (`newLine`). */
export const RNG_STREAM_NEW_LINES = 0x9e37_79b9;

/** Vérifie qu'une valeur reçue du réseau est une seed uint32 valide. */
export function isValidSeed(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_UINT32_SEED
  );
}

/** Génère une seed uint32 aléatoire (cryptographique si disponible). */
export function generateSeed(): number {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buffer);
    return buffer[0] ?? 0;
  }
  return Math.floor(Math.random() * 0x1_0000_0000);
}

/**
 * PRNG déterministe Mulberry32 (période 2^32, zéro dépendance, identique sur tous les moteurs JS).
 * Chaque instance conserve son propre état afin de ne jamais désynchroniser les joueurs.
 */
export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

/** Dérive un flux PRNG indépendant à partir d'une seed partagée et d'un sel. */
export function deriveRngStream(seed: number, salt: number): RngFn {
  return createSeededRng((seed ^ salt) >>> 0);
}
