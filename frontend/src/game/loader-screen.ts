import type { Engine } from '../engine/engine';
import { Sprite, TextSprite } from '../engine/sprites';
import type { LoadStats, ScreenLoaderConfig } from '../engine/types';
import { GAME_IMAGES, GAME_SOUNDS } from './assets';

/** Écran de préchargement affichant le logo et le pourcentage. */
export class LoaderScreen implements ScreenLoaderConfig {
  readonly images = GAME_IMAGES;
  readonly sounds = GAME_SOUNDS;

  private percentText: TextSprite | null = null;
  private percentShadow: TextSprite | null = null;

  init(engine: Engine): void {
    engine.setBackgroundColor('#660066');

    const logo = engine.addSprite(new Sprite(engine.getImage('/fb_logo.png'), 20, 4, 1));
    logo.setZoom(0.5);

    engine.addSprite(new TextSprite('Chargement... ', 'black', '20px Arial', 242, 202, 1));
    engine.addSprite(new TextSprite('Chargement... ', 'white', '20px Arial', 240, 200, 2));

    this.percentShadow = engine.addSprite(new TextSprite('0%', 'black', '60px Arial', 264, 264, 1));
    this.percentText = engine.addSprite(new TextSprite('0%', 'white', '60px Arial', 260, 260, 2));
  }

  update(_engine: Engine, stats: LoadStats): void {
    const value = `${Math.floor((100 * stats.loaded) / Math.max(1, stats.total))}%`;
    this.percentText?.setText(value);
    this.percentShadow?.setText(value);
  }
}
