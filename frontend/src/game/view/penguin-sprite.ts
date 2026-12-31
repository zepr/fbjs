import {
  ControlAction,
  type BoardPosition,
  type ControlActionValue,
} from '../../core/types';
import type { Engine } from '../../engine/engine';
import { ClipFlip, ClipSprite } from '../../engine/sprites';
import { DERIVED_IMAGE } from '../assets';

const PenguinState = {
  Playing: 0,
  Won: 1,
  Lost: 2,
} as const;
type PenguinStateValue = (typeof PenguinState)[keyof typeof PenguinState];

/** Animation du pingouin à partir du spritesheet (394 vignettes). */
export class PenguinSprite {
  private readonly flipped: boolean;
  private readonly sprite: ClipSprite;
  private idx = 19;
  private wait = 0;
  private state: PenguinStateValue = PenguinState.Playing;

  constructor(engine: Engine, position: BoardPosition, mini: boolean, isFlip: boolean) {
    this.flipped = isFlip && !mini;

    let width = 80;
    let height = 60;
    let px = position.x;
    let py = position.y;
    let imageSrc: string;

    if (mini) {
      width = 40;
      height = 30;
      py += 188;
      px += 94;
      imageSrc = DERIVED_IMAGE.penguinMini;
    } else {
      py += 380;
      if (isFlip) {
        px -= 35;
        imageSrc = DERIVED_IMAGE.penguinRev;
      } else {
        px += 210;
        imageSrc = '/game/images/penguin.png';
      }
    }

    const flipBits = this.flipped ? ClipFlip.Horizontal : ClipFlip.None;
    this.sprite = engine.addSprite(
      new ClipSprite(engine.getImage(imageSrc), px, py, 1, width, height, flipBits),
    );
    this.sprite.setClipIndex(this.idx);
  }

  animate(rawAction: ControlActionValue): void {
    let action: ControlActionValue = rawAction;
    if (this.flipped) {
      if (action === ControlAction.Left) {
        action = ControlAction.Right;
      } else if (action === ControlAction.Right) {
        action = ControlAction.Left;
      }
    }

    if (this.state === PenguinState.Playing) {
      switch (action) {
        case ControlAction.None:
          this.wait++;
          if (this.wait > 50 && this.wait < 147) {
            this.idx = this.idx >= 72 ? this.idx + 1 : 72;
          } else if (this.wait >= 147) {
            this.idx--;
            if (this.idx === 72) {
              this.idx = 19;
              this.wait = 0;
            }
          } else if (this.idx < 19) {
            this.idx++;
          } else if (this.idx > 50) {
            this.idx--;
          } else if (this.idx > 19 && this.idx < 50) {
            this.idx++;
          }
          break;
        case ControlAction.Left:
          this.wait = 0;
          if (this.idx <= 19) {
            if (this.idx > 0) {
              this.idx--;
            }
          } else {
            this.idx = 19;
          }
          break;
        case ControlAction.Right:
          this.wait = 0;
          if (this.idx >= 50 && this.idx < 72) {
            if (this.idx < 70) {
              this.idx++;
            }
          } else {
            this.idx = 51;
          }
          break;
        case ControlAction.Fire:
          this.wait = 0;
          this.idx = 20;
          break;
        default:
          break;
      }
    } else if (this.state === PenguinState.Won) {
      if (this.idx < 169 || this.idx >= 235) {
        this.idx = 169;
      } else {
        this.idx++;
      }
    } else if (this.idx < 236) {
      this.idx = 236;
    } else if (this.idx < 393) {
      this.idx++;
    }

    this.sprite.setClipIndex(this.idx);
  }

  end(won: boolean): void {
    this.state = won ? PenguinState.Won : PenguinState.Lost;
  }
}
