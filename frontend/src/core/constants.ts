export const CANVAS_WIDTH = 640;
export const CANVAS_HEIGHT = 480;

export const GRID_ROWS = 18;
export const GRID_VISIBLE_ROWS = 15;
export const GRID_COLS = 8;
export const LOSE_ROW = 12;

export const BUBBLE_DIAMETER = 32;
export const BUBBLE_HALF = 16;
export const BUBBLE_ROW_HEIGHT = 28;
export const MINI_BUBBLE_HALF = 8;
export const MINI_BUBBLE_COL_WIDTH = 16;
export const MINI_BUBBLE_ROW_HEIGHT = 14;

/** Distance carrée de collision : 28² = 784. */
export const COLLISION_DISTANCE_SQ = 784;

/** Largeur maximale utile pour le centre x d'une bulle (8 × 32 - 32 = 224). */
export const BOARD_MAX_BALL_X = 224;

/** Coordonnées locales du lanceur et de la prochaine bulle. */
export const LAUNCH_BALL_X = 112;
export const LAUNCH_BALL_Y = 356;
export const NEXT_BALL_X = 112;
export const NEXT_BALL_Y = 406;

/** Vitesse de base d'une bulle tirée (pixels par sous-pas). */
export const BALL_SPEED = 5;
export const PHYSICS_SUBSTEPS = 3;

/** Angles autorisés du lanceur (en degrés). */
export const MIN_LAUNCHER_ANGLE = -87;
export const MAX_LAUNCHER_ANGLE = 87;
export const LAUNCHER_ANGLE_STEP = 3;

/** Nombre de tirs avant descente de ligne / compresseur (9e tir). */
export const BALLS_BEFORE_DROP = 9;

/** Fréquence de la boucle de simulation (40 Hz = 25 ms). */
export const TICK_INTERVAL_MS = 25;

/** Constantes de timer Hurry up (en ticks de 25 ms). */
export const HURRY_WARN_TICKS = 160;
export const HURRY_BLINK_INTERVAL = 18;
export const HURRY_AUTO_FIRE_TICKS = 360;

/** Nombre de niveaux solo. */
export const SOLO_LEVEL_COUNT = 100;

/** Constantes d'évaluation de l'IA. */
export const CPU_POINTS_SAME_COLOR = 4;
export const CPU_POINTS_DETACHED = 6;
export const CPU_ANGLE_COUNT = 59;

export const CPU_GRID_POINTS_EVEN: readonly (readonly number[])[] = [
  [3, 2, 3, 4, 4, 3, 2, 3],
  [5, 5, 4, 5, 4, 5, 5],
  [5, 4, 4, 5, 5, 4, 4, 5],
  [5, 4, 4, 3, 4, 4, 5],
  [5, 4, 3, 2, 2, 3, 4, 5],
  [4, 3, 2, 2, 2, 3, 4],
  [4, 3, 2, 2, 2, 2, 3, 4],
  [3, 2, 1, 2, 1, 2, 3],
  [3, 2, 1, 1, 1, 1, 2, 3],
  [2, 1, 1, 1, 1, 1, 2],
  [1, 1, 1, 1, 1, 1, 1, 1],
];

export const CPU_GRID_POINTS_ODD: readonly (readonly number[])[] = [
  [3, 2, 3, 4, 3, 2, 3],
  [5, 5, 4, 5, 5, 4, 5, 5],
  [5, 4, 4, 5, 4, 4, 5],
  [5, 4, 4, 3, 3, 4, 4, 5],
  [5, 4, 3, 2, 3, 4, 5],
  [4, 3, 2, 2, 2, 2, 3, 4],
  [4, 3, 2, 2, 2, 3, 4],
  [3, 2, 1, 2, 2, 1, 2, 3],
  [3, 2, 1, 1, 1, 2, 3],
  [2, 1, 1, 1, 1, 1, 1, 2],
  [1, 1, 1, 1, 1, 1, 1],
];
