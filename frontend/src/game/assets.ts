import type { BubbleColor } from '../core/types';

export const GAME_IMAGES: readonly string[] = [
  '/fb_logo.png',
  '/game/images/backgrnd.png',
  '/game/images/back_one_player.png',
  '/game/images/back_multiplayer.png',
  '/game/images/banane-mini.png',
  '/game/images/banane.png',
  '/game/images/bubble_lose-mini.png',
  '/game/images/bubble_lose.png',
  '/game/images/bubble-1-mini.png',
  '/game/images/bubble-1.gif',
  '/game/images/bubble-2-mini.png',
  '/game/images/bubble-2.gif',
  '/game/images/bubble-3-mini.png',
  '/game/images/bubble-3.gif',
  '/game/images/bubble-4-mini.png',
  '/game/images/bubble-4.gif',
  '/game/images/bubble-5-mini.png',
  '/game/images/bubble-5.gif',
  '/game/images/bubble-6-mini.png',
  '/game/images/bubble-6.gif',
  '/game/images/bubble-7-mini.png',
  '/game/images/bubble-7.gif',
  '/game/images/bubble-8-mini.png',
  '/game/images/bubble-8.gif',
  '/game/images/compressor_ext.png',
  '/game/images/compressor_main.png',
  '/game/images/lose_panel.png',
  '/game/images/win_panel.png',
  '/game/images/hurry_p1.png',
  '/game/images/penguin.png',
  '/game/images/shooter-mini.png',
  '/game/images/shooter.png',
  '/game/images/tomate-mini.png',
  '/game/images/tomate.png',
];

export const GAME_SOUNDS: readonly string[] = [
  '/game/sounds/applause.mp3',
  '/game/sounds/destroy_group.mp3',
  '/game/sounds/hurry.mp3',
  '/game/sounds/launch.mp3',
  '/game/sounds/lose.mp3',
  '/game/sounds/malus.mp3',
  '/game/sounds/rebound.mp3',
  '/game/sounds/stick.mp3',
  '/game/sounds/newroot.mp3',
  '/game/sounds/newroot_solo.mp3',
];

export const SOUND = {
  applause: '/game/sounds/applause.mp3',
  destroyGroup: '/game/sounds/destroy_group.mp3',
  hurry: '/game/sounds/hurry.mp3',
  launch: '/game/sounds/launch.mp3',
  lose: '/game/sounds/lose.mp3',
  malus: '/game/sounds/malus.mp3',
  rebound: '/game/sounds/rebound.mp3',
  stick: '/game/sounds/stick.mp3',
  newRoot: '/game/sounds/newroot.mp3',
  newRootSolo: '/game/sounds/newroot_solo.mp3',
} as const;

export const DERIVED_IMAGE = {
  penguinRev: '/game/images/penguin_rev.png',
  penguinMini: '/game/images/penguin_mini.png',
} as const;

export function getBubbleImagePath(color: BubbleColor, mini: boolean): string {
  return mini ? `/game/images/bubble-${color}-mini.png` : `/game/images/bubble-${color}.gif`;
}
