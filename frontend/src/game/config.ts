import type { BoardPosition } from '../core/types';

export interface LayoutConfig {
  readonly background: string;
  readonly player: BoardPosition;
  readonly opponents: readonly BoardPosition[];
  readonly mini: boolean;
}

export const BOARD_LAYOUTS: Readonly<{
  solo: LayoutConfig;
  versus: LayoutConfig;
  multi: LayoutConfig;
}> = {
  solo: {
    background: '/game/images/back_one_player.png',
    player: { x: 190, y: 40 },
    opponents: [],
    mini: false,
  },
  versus: {
    background: '/game/images/backgrnd.png',
    player: { x: 30, y: 40, gage: 'right' },
    opponents: [{ x: 354, y: 40, gage: 'left' }],
    mini: false,
  },
  multi: {
    background: '/game/images/back_multiplayer.png',
    player: { x: 192, y: 40, gage: 'low-left' },
    opponents: [
      { x: 20, y: 18, gage: 'left', top: true },
      { x: 492, y: 18, gage: 'right', top: true },
      { x: 20, y: 246, gage: 'left' },
      { x: 492, y: 246, gage: 'right' },
    ],
    mini: true,
  },
};
