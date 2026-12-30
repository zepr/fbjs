import {
  BALLS_BEFORE_DROP,
  BALL_SPEED,
  LAUNCHER_ANGLE_STEP,
  LAUNCH_BALL_X,
  LAUNCH_BALL_Y,
  MAX_LAUNCHER_ANGLE,
  MIN_LAUNCHER_ANGLE,
  NEXT_BALL_X,
  NEXT_BALL_Y,
  PHYSICS_SUBSTEPS,
  SOLO_LEVEL_COUNT,
} from '../../core/constants';
import {
  createGridFromPattern,
  generateNewLine,
  generateUpLine,
  isGridLost,
  moveGridDown,
  moveGridUp,
  setCell,
} from '../../core/grid';
import { stepBall } from '../../core/physics';
import {
  clearMarked,
  findBestChainTarget,
  getDetachedByColor,
  markClusters,
  pickNextBubbleColor,
} from '../../core/rules';
import type { RngFn } from '../../core/rng';
import {
  ControlAction,
  GameStep,
  type Ball,
  type BubbleGrid,
  type ControlActionValue,
  type GameState,
} from '../../core/types';
import type { Engine } from '../../engine/engine';
import type { InputSnapshot } from '../../engine/types';
import type { GameTransport } from '../../network/game-transport';
import type { GamePeerMessage } from '../../network/protocol';
import { SOUND } from '../assets';
import { BoardView } from '../view/board-view';

export interface PlayerRngStreams {
  readonly nextBall: RngFn;
  readonly newLine: RngFn;
}

export interface PlayerCallbacks {
  readonly onRestartSoloLevel: (nextLevel: number, soloLevels: readonly (readonly string[])[]) => void;
  readonly rngStreams?: PlayerRngStreams;
}

/** Logique commune de la machine à états d'un joueur (local, IA ou réseau). */
export abstract class BasePlayer {
  readonly username: string;
  readonly token: string;
  readonly gameState: GameState;
  readonly netSend: boolean;

  protected readonly engine: Engine;
  protected readonly transport: GameTransport;
  protected readonly players: Map<string, BasePlayer>;
  protected readonly grid: BubbleGrid;
  protected readonly view: BoardView;
  protected readonly actions: GamePeerMessage[] = [];
  protected readonly callbacks: PlayerCallbacks;
  private readonly ballRng: RngFn;
  private readonly newLineRng: RngFn;

  protected launchBall: Ball;
  protected nextBall: Ball | null;
  protected futureBall: Ball | null = null;
  protected launcherAngle = 0;

  protected potentialBalls = 0;
  protected validBalls = 0;
  winner = false;

  constructor(
    name: string,
    token: string,
    gameState: GameState,
    engine: Engine,
    transport: GameTransport,
    netSend: boolean,
    players: Map<string, BasePlayer>,
    callbacks: PlayerCallbacks,
  ) {
    this.username = name;
    this.token = token;
    this.gameState = gameState;
    this.engine = engine;
    this.transport = transport;
    this.netSend = netSend;
    this.players = players;
    this.callbacks = callbacks;
    this.ballRng = callbacks.rngStreams?.nextBall ?? Math.random;
    this.newLineRng = callbacks.rngStreams?.newLine ?? Math.random;

    this.grid = createGridFromPattern(this.gameState.pattern);

    if (this.gameState.useCompressor) {
      this.gameState.launchBall = pickNextBubbleColor(this.grid, true) ?? 1;
      this.gameState.nextBall = pickNextBubbleColor(this.grid, true) ?? 1;
    }

    this.view = new BoardView(this.gameState, this.engine);

    this.launchBall = { x: LAUNCH_BALL_X, y: LAUNCH_BALL_Y, color: this.gameState.launchBall };
    this.nextBall = { x: NEXT_BALL_X, y: NEXT_BALL_Y, color: this.gameState.nextBall };

    this.view.newLaunchBall(this.launchBall);
    this.view.newNextBall(this.nextBall);
  }

  protected abstract computeControl(input: InputSnapshot): ControlActionValue;

  addMessage(message: GamePeerMessage): void {
    this.actions.push(message);
  }

  addBalls(count: number, confirm: boolean): void {
    this.potentialBalls += count;
    if (confirm) {
      this.validBalls += count;
      this.view.gage.addBalls(count);
      this.transport.send({
        action: 'confirm',
        token: this.token,
        count,
      });
    }
  }

  confirmBalls(count: number): void {
    this.validBalls += count;
    this.view.gage.addBalls(count);
  }

  markDisconnected(): void {
    this.gameState.step = GameStep.Lost;
  }

  dispose(): void {
    // Surchargé par CpuPlayer pour terminer son Web Worker
  }

  run(input: InputSnapshot): void {
    const control = this.computeControl(input);
    this.applyControl(control);
    this.view.penguin.animate(control);
    this.stepStateMachine();
    this.view.fall();
  }

  private applyControl(control: ControlActionValue): void {
    switch (control) {
      case ControlAction.Left:
        if (this.launcherAngle > MIN_LAUNCHER_ANGLE) {
          this.launcherAngle -= LAUNCHER_ANGLE_STEP;
          this.view.turnLauncher(this.launcherAngle);
        }
        break;
      case ControlAction.Right:
        if (this.launcherAngle < MAX_LAUNCHER_ANGLE) {
          this.launcherAngle += LAUNCHER_ANGLE_STEP;
          this.view.turnLauncher(this.launcherAngle);
        }
        break;
      case ControlAction.Fire:
        this.handleFire();
        break;
      case ControlAction.Quit:
        this.handleQuit();
        break;
      default:
        break;
    }
  }

  private handleFire(): void {
    if (this.gameState.step !== GameStep.Ready || !this.nextBall) {
      return;
    }

    const rad = ((this.launcherAngle - 90) * Math.PI) / 180;
    this.gameState.move = {
      x: BALL_SPEED * Math.cos(rad),
      y: BALL_SPEED * Math.sin(rad),
    };

    this.engine.playSound(SOUND.launch);

    if (this.netSend) {
      this.gameState.launchBall = this.gameState.nextBall;
      const picked = pickNextBubbleColor(this.grid, this.gameState.useCompressor, this.ballRng);
      this.gameState.nextBall = picked ?? this.gameState.nextBall;

      if (this.gameState.nbBalls === BALLS_BEFORE_DROP - 1 && !this.gameState.useCompressor) {
        this.gameState.newLine = generateNewLine(this.gameState.odd, this.newLineRng);
      }

      if (this.validBalls > 0) {
        this.gameState.upLine = generateUpLine(this.validBalls);
      }

      this.transport.send({
        action: 'fire',
        token: this.token,
        direction: this.launcherAngle,
        nextBall: this.gameState.nextBall,
        newLine: this.gameState.newLine,
        upLine: this.gameState.upLine,
      });
    }

    this.nextBall.y = LAUNCH_BALL_Y;
    this.view.moveNextBall(this.nextBall);

    this.futureBall = { x: NEXT_BALL_X, y: NEXT_BALL_Y, color: this.gameState.nextBall };
    this.view.newFutureBall(this.futureBall);

    this.gameState.step = GameStep.Move;
  }

  private handleQuit(): void {
    if (this.gameState.useCompressor && this.gameState.soloLevels) {
      const nextLevel = this.winner ? this.gameState.level + 1 : this.gameState.level;
      if (nextLevel >= SOLO_LEVEL_COUNT || nextLevel >= this.gameState.soloLevels.length) {
        this.engine.leave();
      } else {
        this.callbacks.onRestartSoloLevel(nextLevel, this.gameState.soloLevels);
      }
      return;
    }

    this.engine.leave();
  }

  private stepStateMachine(): void {
    switch (this.gameState.step) {
      case GameStep.Move:
        for (let i = 0; i < PHYSICS_SUBSTEPS && this.gameState.step === GameStep.Move; i++) {
          if (this.gameState.move) {
            const result = stepBall(this.grid, this.launchBall, this.gameState.move, this.gameState);
            if (result.rebounded) {
              this.engine.playSound(SOUND.rebound);
            }
            if (result.pinnedCell) {
              this.gameState.ballFixed = result.pinnedCell;
              this.gameState.move = null;
            }
          } else {
            this.gameState.step = GameStep.MoveFixed;
          }
        }
        this.view.moveLaunchBall(this.launchBall);
        break;

      case GameStep.MoveFixed:
      case GameStep.ChainFixed:
        this.handleFixed();
        break;

      case GameStep.Chain:
        if (this.view.moveChain() && this.gameState.reactionTarget) {
          const target = this.gameState.reactionTarget;
          setCell(this.grid, target.row, target.col, target.color);
          this.gameState.ballFixed = { row: target.row, col: target.col };
          this.gameState.reactionTarget = null;
          this.gameState.step = GameStep.ChainFixed;
        }
        break;

      case GameStep.BallsUp:
        this.handleBallsUp();
        break;

      case GameStep.MovingUp:
        if (this.view.moveUpBalls()) {
          this.gameState.step = GameStep.BallsDown;
        }
        break;

      case GameStep.BallsDown:
        this.handleBallsDown();
        break;

      case GameStep.Status:
        this.handleStatus();
        break;

      case GameStep.Lost:
        this.view.penguin.end(false);
        this.view.showLost(this.gameState.useCompressor);
        if (this.gameState.useCompressor && this.view.isGameOver()) {
          this.gameState.endOfGame = true;
        }
        break;

      case GameStep.Won:
        this.view.penguin.end(true);
        this.view.showWon(this.username);
        if (this.view.isGameOver()) {
          for (const player of this.players.values()) {
            player.gameState.endOfGame = true;
          }
        }
        break;

      default:
        if (this.winner) {
          this.gameState.step = GameStep.Won;
        }
        break;
    }
  }

  private handleFixed(): void {
    const fixed = this.gameState.ballFixed;
    if (!fixed) {
      this.gameState.step = GameStep.BallsUp;
      return;
    }

    this.view.pinBall(fixed);

    const markGrid = markClusters(this.grid, fixed, this.launchBall.color, this.gameState);
    if (markGrid) {
      this.engine.playSound(SOUND.destroyGroup);

      if (this.gameState.chainReaction) {
        const detached = getDetachedByColor(this.grid, markGrid);
        if (this.gameState.sendOpponents === 0) {
          this.gameState.sendOpponents = 1;
        }
        this.gameState.sendOpponents += clearMarked(this.grid, markGrid) - 1;

        if (detached) {
          const target = findBestChainTarget(this.grid, detached, this.gameState);
          const source = target ? detached[target.color] : undefined;
          if (target && source) {
            this.gameState.reactionTarget = target;
            this.view.setChain(source, target, this.gameState);
            this.launchBall = { x: target.col, y: target.row, color: target.color };
            this.gameState.step = GameStep.Chain;
          } else {
            this.gameState.step = GameStep.BallsUp;
          }
        } else {
          this.gameState.step = GameStep.BallsUp;
        }
      } else {
        this.gameState.sendOpponents += clearMarked(this.grid, markGrid);
        this.gameState.step = GameStep.BallsUp;
      }

      this.view.clear(markGrid);
    } else {
      this.gameState.step = GameStep.BallsUp;
      this.engine.playSound(SOUND.stick);
    }

    this.gameState.ballFixed = null;
  }

  private handleBallsUp(): void {
    if (this.gameState.sendOpponents > 3 && this.players.size > 1 && this.netSend) {
      const toSend = this.gameState.sendOpponents - 3;
      const opponentTokens = Array.from(this.players.keys()).filter((tok) => tok !== this.token);

      if (opponentTokens.length > 0) {
        const dispatch: Record<string, number> = {};
        for (let i = 0; i < toSend; i++) {
          const chosen = opponentTokens[Math.floor(Math.random() * opponentTokens.length)];
          if (chosen) {
            dispatch[chosen] = (dispatch[chosen] ?? 0) + 1;
          }
        }

        this.transport.send({
          action: 'send',
          token: this.token,
          dispatch,
        });

        for (const [targetToken, count] of Object.entries(dispatch)) {
          const targetPlayer = this.players.get(targetToken);
          targetPlayer?.addBalls(count, targetPlayer.netSend);
        }
      }
    }
    this.gameState.sendOpponents = 0;

    if (this.gameState.upLine !== null) {
      this.engine.playSound(SOUND.malus);

      const placements = moveGridUp(this.grid, this.gameState.upLine, this.gameState.odd);
      for (const item of placements) {
        this.view.addUpBall(
          item.targetRow,
          item.targetCol,
          item.sourceIndex,
          item.color,
          this.gameState.odd,
          7 - item.sourceIndex,
        );
      }

      this.gameState.upLine = null;
      this.validBalls -= placements.length;
      this.view.gage.addBalls(-placements.length);
      this.potentialBalls -= placements.length;
      this.gameState.step = GameStep.MovingUp;
    } else {
      this.gameState.step = GameStep.BallsDown;
    }
  }

  private handleBallsDown(): void {
    this.gameState.nbBalls++;
    if (this.gameState.nbBalls === BALLS_BEFORE_DROP) {
      this.gameState.nbBalls = 0;
      this.gameState.odd = !this.gameState.odd;

      if (this.gameState.useCompressor) {
        this.engine.playSound(SOUND.newRootSolo);
        this.gameState.compressorPosition++;
        this.gameState.newLine = null;
      } else {
        this.engine.playSound(SOUND.newRoot);
      }

      moveGridDown(this.grid, this.gameState.newLine);
      this.view.moveDown(this.gameState.newLine);
    }

    if (this.nextBall) {
      this.launchBall = this.nextBall;
    }
    this.nextBall = this.futureBall;
    this.futureBall = null;

    this.view.switchBalls();
    this.gameState.step = GameStep.Status;
  }

  private handleStatus(): void {
    if (this.gameState.useCompressor && pickNextBubbleColor(this.grid, true) === null) {
      this.winner = true;
    }

    if (this.winner) {
      this.engine.playSound(SOUND.applause);
      this.gameState.step = GameStep.Won;
    } else if (isGridLost(this.grid)) {
      this.engine.playSound(SOUND.lose);
      this.gameState.step = GameStep.Lost;
      this.transport.send({ type: 'srv::', cmd: 'lost', token: this.token });
    } else {
      this.gameState.step = GameStep.Ready;
    }
  }
}
