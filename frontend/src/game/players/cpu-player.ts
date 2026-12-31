import { cloneGrid } from '../../core/grid';
import {
  ControlAction,
  GameStep,
  type ControlActionValue,
  type GameState,
} from '../../core/types';
import type { CpuComputeRequest, CpuComputeResponse } from '../../cpu/types';
import type { Engine } from '../../engine/engine';
import type { InputSnapshot } from '../../engine/types';
import type { GameTransport } from '../../network/game-transport';
import { BasePlayer, type PlayerCallbacks } from './base-player';

const CpuState = {
  Ready: 0,
  Compute: 1,
  Moving: 2,
  Waiting: 3,
} as const;
type CpuStateValue = (typeof CpuState)[keyof typeof CpuState];

/** Joueur contrôlé par un Web Worker TypeScript dédié (résilié proprement en fin de partie). */
export class CpuPlayer extends BasePlayer {
  private readonly worker: Worker;
  private cpuState: CpuStateValue = CpuState.Ready;
  private computedDirection: number | null = null;

  constructor(
    name: string,
    token: string,
    gameState: GameState,
    engine: Engine,
    transport: GameTransport,
    players: Map<string, BasePlayer>,
    callbacks: PlayerCallbacks,
  ) {
    super(name, token, gameState, engine, transport, true, players, callbacks);

    this.worker = new Worker(new URL('../../cpu/cpu.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.addEventListener('message', (event: MessageEvent<CpuComputeResponse>) => {
      if (event.data.token === this.token) {
        this.computedDirection = event.data.direction;
      }
    });
  }

  protected computeControl(input: InputSnapshot): ControlActionValue {
    let control: ControlActionValue = ControlAction.None;

    switch (this.cpuState) {
      case CpuState.Ready: {
        const request: CpuComputeRequest = {
          token: this.token,
          ball: { ...this.launchBall },
          state: {
            odd: this.gameState.odd,
            compressorPosition: this.gameState.compressorPosition,
          },
          grid: cloneGrid(this.grid),
        };
        this.worker.postMessage(request);
        this.cpuState = CpuState.Compute;
        break;
      }
      case CpuState.Compute:
        if (this.computedDirection !== null) {
          this.cpuState = CpuState.Moving;
        }
        break;
      case CpuState.Moving:
        if (this.computedDirection === null) {
          this.cpuState = CpuState.Ready;
        } else if (this.computedDirection < this.launcherAngle) {
          control = ControlAction.Left;
        } else if (this.computedDirection > this.launcherAngle) {
          control = ControlAction.Right;
        } else {
          control = ControlAction.Fire;
          this.cpuState = CpuState.Waiting;
          this.computedDirection = null;
        }
        break;
      case CpuState.Waiting:
        if (this.gameState.step === GameStep.Ready) {
          this.cpuState = CpuState.Ready;
        }
        break;
      default:
        break;
    }

    if (this.gameState.endOfGame && input.isConfirmQuit()) {
      control = ControlAction.Quit;
    }

    return control;
  }

  override dispose(): void {
    this.worker.terminate();
  }
}
