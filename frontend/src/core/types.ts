/** Couleur de bulle valide (1 à 8). */
export type BubbleColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Valeur d'une cellule de la grille : 0 = vide, 1..8 = couleur de bulle. */
export type CellValue = 0 | BubbleColor;

/** Grille logique 18 lignes × 8 colonnes. */
export type BubbleGrid = CellValue[][];

/** Marqueur de parcours pour les groupes / bulles attachées. */
export type MarkValue = 0 | 1 | 2;

/** Grille de marquage 18 lignes × 8 colonnes. */
export type MarkGrid = MarkValue[][];

/** Coordonnées en pixels dans le repère local d'un plateau (largeur 256, hauteur 480). */
export interface PixelPoint {
  x: number;
  y: number;
}

/** Coordonnées logiques dans la grille hexagonale. */
export interface GridCell {
  readonly row: number;
  readonly col: number;
}

/** Balle en cours de jeu (coordonnées locales en pixels ou grille selon le contexte). */
export interface Ball {
  x: number;
  y: number;
  color: BubbleColor;
}

/** Balle préparée pour une réaction en chaîne (coordonnées dans la grille). */
export interface ChainTarget extends GridCell {
  readonly color: BubbleColor;
}

/** Position d'une nouvelle bulle envoyée par le bas (malus). */
export interface UpBallPlacement {
  readonly targetRow: number;
  readonly targetCol: number;
  readonly sourceIndex: number;
  readonly color: BubbleColor;
}

/** Position d'un plateau dans le canvas 640×480. */
export type GagePlacement = 'left' | 'right' | 'low-left';

export interface BoardPosition {
  readonly x: number;
  readonly y: number;
  readonly gage?: GagePlacement;
  readonly top?: boolean;
}

/** Bitmask des contrôles de clavier assignés à un joueur local. */
export const KeyBinding = {
  Left: 1,
  Right: 2,
  Both: 3,
} as const;
export type KeyBindingMask = number;

/** Action retournée par la méthode `move()` d'un joueur. */
export const ControlAction = {
  None: 0,
  Left: 1,
  Right: 2,
  Fire: 4,
  Quit: 8,
} as const;
export type ControlActionValue = (typeof ControlAction)[keyof typeof ControlAction];

/** Étapes de la machine à états d'un joueur. */
export const GameStep = {
  Ready: 1,
  Move: 2,
  MoveFixed: 3,
  Chain: 4,
  ChainFixed: 5,
  BallsUp: 6,
  MovingUp: 7,
  BallsDown: 8,
  Status: 9,
  Lost: 10,
  Won: 11,
} as const;
export type GameStepValue = (typeof GameStep)[keyof typeof GameStep];

/** État mutable d'un plateau de joueur. */
export interface GameState {
  position: BoardPosition;
  useCompressor: boolean;
  odd: boolean;
  compressorPosition: number;
  chainReaction: boolean;
  keys: KeyBindingMask;
  mini: boolean;
  rebound: boolean;
  move: PixelPoint | null;
  ballFixed: GridCell | null;
  step: GameStepValue;
  nbBalls: number;
  reactionTarget: ChainTarget | null;
  sendOpponents: number;
  launchBall: BubbleColor;
  nextBall: BubbleColor;
  pattern: readonly string[];
  soloLevels: readonly (readonly string[])[] | null;
  newLine: string | null;
  upLine: string | null;
  endOfGame: boolean;
  life: number;
  level: number;
}

/** État minimal nécessaire au calcul physique (partagé avec le Web Worker IA). */
export interface PhysicsState {
  readonly odd: boolean;
  readonly compressorPosition: number;
}

/** Conversion sûre d'un caractère ou entier en CellValue. */
export function parseCellValue(raw: string | number | undefined): CellValue {
  if (raw === undefined) {
    return 0;
  }
  const num = typeof raw === 'number' ? raw : Number.parseInt(raw, 10);
  if (num >= 1 && num <= 8) {
    return num as BubbleColor;
  }
  return 0;
}

/** Vérifie qu'un nombre est une couleur de bulle valide (1..8). */
export function isBubbleColor(value: unknown): value is BubbleColor {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 8;
}

/** Tire une couleur de bulle aléatoire entre 1 et 8. */
export function randomBubbleColor(rng: () => number = Math.random): BubbleColor {
  return (Math.floor(rng() * 8) + 1) as BubbleColor;
}
