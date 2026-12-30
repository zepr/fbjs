import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../core/constants';
import {
  createSeededRng,
  deriveRngStream,
  RNG_STREAM_NEW_LINES,
} from '../core/rng';
import {
  GameStep,
  KeyBinding,
  type BoardPosition,
  type GameState,
} from '../core/types';
import type { Engine } from '../engine/engine';
import { flipImageHorizontal, scaleImage } from '../engine/sprites';
import type { GameScreenContract } from '../engine/types';
import type { GameTransport } from '../network/game-transport';
import {
  isGamePeerMessage,
  type GameConfig,
  type GameIncomingMessage,
} from '../network/protocol';
import { DERIVED_IMAGE } from './assets';
import { BOARD_LAYOUTS, type LayoutConfig } from './config';
import type { BasePlayer } from './players/base-player';
import { CpuPlayer } from './players/cpu-player';
import { LocalPlayer } from './players/local-player';
import { NetPlayer } from './players/net-player';

/** Écran principal d'une partie (1 à 5 joueurs). */
export class GameScreen implements GameScreenContract {
  private readonly config: GameConfig;
  private readonly transport: GameTransport;
  private readonly onNotify: (message: string) => void;
  private readonly players = new Map<string, BasePlayer>();

  private gameRunning = true;
  private restarting = false;

  constructor(
    config: GameConfig,
    transport: GameTransport,
    onNotify: (message: string) => void,
  ) {
    this.config = config;
    this.transport = transport;
    this.onNotify = onNotify;
  }

  init(engine: Engine): void {
    this.transport.setListener((msg) => {
      this.onMessage(msg, engine);
    });

    const layout = this.selectLayout();
    const first = this.config.players[0];
    const second = this.config.players[1];
    const hotSeat = this.config.players.length === 2 && first !== undefined && second !== undefined && first.type === second.type;

    this.ensureDerivedImages(engine);

    const backCanvas = document.createElement('canvas');
    backCanvas.width = CANVAS_WIDTH;
    backCanvas.height = CANVAS_HEIGHT;
    const backCtx = backCanvas.getContext('2d');
    if (backCtx) {
      backCtx.drawImage(engine.getImage(layout.background), 0, 0);
    }

    const soloMode = this.config.players.length === 1;
    const levelIndex = this.config.level ?? 0;
    const activePattern = this.config.soloLevels
      ? (this.config.soloLevels[levelIndex] ?? this.config.pattern)
      : this.config.pattern;

    let oppIndex = 0;

    for (let i = 0; i < this.config.players.length; i++) {
      const playerCfg = this.config.players[i];
      if (!playerCfg) continue;

      const gameState: GameState = {
        position: layout.player,
        useCompressor: soloMode,
        odd: false,
        compressorPosition: 0,
        chainReaction: !soloMode && this.config.chain,
        keys: KeyBinding.Both,
        mini: false,
        rebound: false,
        move: null,
        ballFixed: null,
        step: GameStep.Ready,
        nbBalls: 0,
        reactionTarget: null,
        sendOpponents: 0,
        launchBall: this.config.currentBall,
        nextBall: this.config.nextBall,
        pattern: activePattern,
        soloLevels: this.config.soloLevels ?? null,
        newLine: null,
        upLine: null,
        endOfGame: false,
        life: 4,
        level: levelIndex,
      };

      const rngStreams =
        !soloMode && this.config.seed !== undefined
          ? {
              nextBall: createSeededRng(this.config.seed),
              newLine: deriveRngStream(this.config.seed, RNG_STREAM_NEW_LINES),
            }
          : undefined;

      const callbacks = {
        onRestartSoloLevel: (
          nextLevel: number,
          soloLevels: readonly (readonly string[])[],
        ): void => {
          this.restarting = true;
          const nextPattern = soloLevels[nextLevel] ?? [];
          engine.start(
            new GameScreen(
              {
                players: [{ token: '1', type: 'player', name: playerCfg.name }],
                currentBall: this.config.currentBall,
                nextBall: this.config.nextBall,
                pattern: nextPattern,
                chain: false,
                level: nextLevel,
                soloLevels,
              },
              this.transport,
              this.onNotify,
            ),
          );
        },
        ...(rngStreams !== undefined ? { rngStreams } : {}),
      };

      let playerInstance: BasePlayer;

      if (playerCfg.type === 'player') {
        if (hotSeat) {
          if (i === 1) {
            gameState.position = layout.opponents[0] ?? layout.player;
            gameState.keys = KeyBinding.Right;
          } else {
            gameState.keys = KeyBinding.Left;
          }
        }
        playerInstance = new LocalPlayer(
          playerCfg.name,
          playerCfg.token,
          gameState,
          engine,
          this.transport,
          this.players,
          callbacks,
        );
      } else if (playerCfg.type === 'opponent') {
        gameState.position = layout.opponents[oppIndex] ?? layout.player;
        gameState.mini = layout.mini;
        oppIndex++;
        playerInstance = new NetPlayer(
          playerCfg.name,
          playerCfg.token,
          gameState,
          engine,
          this.transport,
          this.players,
          callbacks,
        );
      } else {
        if (hotSeat) {
          gameState.position = i === 1 ? (layout.opponents[0] ?? layout.player) : layout.player;
        } else {
          gameState.position = layout.opponents[oppIndex] ?? layout.player;
        }
        gameState.mini = layout.mini;
        oppIndex++;
        playerInstance = new CpuPlayer(
          playerCfg.name,
          playerCfg.token,
          gameState,
          engine,
          this.transport,
          this.players,
          callbacks,
        );
      }

      this.players.set(playerCfg.token, playerInstance);
      if (backCtx) {
        this.drawBoardLabel(backCtx, playerCfg.name, gameState.position, gameState.mini, soloMode, levelIndex, layout.player.y);
      }
    }

    engine.setBackground(backCanvas);
  }

  private selectLayout(): LayoutConfig {
    switch (this.config.players.length) {
      case 1:
        return BOARD_LAYOUTS.solo;
      case 2:
        return BOARD_LAYOUTS.versus;
      default:
        return BOARD_LAYOUTS.multi;
    }
  }

  private ensureDerivedImages(engine: Engine): void {
    const penguin = engine.getImage('/game/images/penguin.png');
    if (!engine.getCachedImage(DERIVED_IMAGE.penguinRev)) {
      engine.setCachedImage(DERIVED_IMAGE.penguinRev, flipImageHorizontal(penguin));
    }
    if (!engine.getCachedImage(DERIVED_IMAGE.penguinMini)) {
      engine.setCachedImage(DERIVED_IMAGE.penguinMini, scaleImage(penguin, 0.5));
    }
  }

  private drawBoardLabel(
    ctx: CanvasRenderingContext2D,
    name: string,
    position: BoardPosition,
    mini: boolean,
    soloMode: boolean,
    levelIndex: number,
    playerBaseY: number,
  ): void {
    if (soloMode) {
      const label = `Niveau ${levelIndex + 1}`;
      ctx.font = '20px arial';
      const posX = 5 + (144 - ctx.measureText(label).width) / 2;
      ctx.fillStyle = 'black';
      ctx.fillText(label, posX + 2, 120);
      ctx.fillStyle = 'white';
      ctx.fillText(label, posX, 118);
      return;
    }

    if (mini) {
      ctx.font = '10px arial';
      const posX = position.x + 8 + (112 - ctx.measureText(name).width) / 2;
      const posY = position.top ? position.y - 6 : position.y + 230;
      ctx.fillStyle = 'black';
      ctx.fillText(name, posX + 1, posY + 1);
      ctx.fillStyle = 'white';
      ctx.fillText(name, posX, posY);
      return;
    }

    ctx.font = '20px arial';
    const posX = position.x + 15 + (224 - ctx.measureText(name).width) / 2;
    const baseY = position.y || playerBaseY;
    ctx.fillStyle = 'black';
    ctx.fillText(name, posX + 2, baseY - 10);
    ctx.fillStyle = 'white';
    ctx.fillText(name, posX, baseY - 12);
  }

  update(engine: Engine): void {
    for (const player of this.players.values()) {
      player.run(engine.input);
    }
  }

  private onMessage(msg: GameIncomingMessage, engine: Engine): void {
    if (isGamePeerMessage(msg)) {
      this.players.get(msg.token)?.addMessage(msg);
      return;
    }

    switch (msg.cmd) {
      case 'close':
        engine.leave();
        if (this.gameRunning) {
          this.onNotify('Déconnecté du serveur de jeu.');
        }
        break;
      case 'victory': {
        this.gameRunning = false;
        const winner = this.players.get(msg.token);
        if (winner) {
          winner.winner = true;
        }
        break;
      }
      case 'defeat':
        this.gameRunning = false;
        break;
      case 'disconnected': {
        // Le serveur Java envoie l'UUID Arena ; si un joueur correspond, on le marque perdu
        const target = this.players.get(msg.token);
        target?.markDisconnected();
        this.onNotify('Un joueur s’est déconnecté.');
        break;
      }
      default:
        break;
    }
  }

  dispose(): void {
    for (const player of this.players.values()) {
      player.dispose();
    }
    this.players.clear();

    if (!this.restarting) {
      this.transport.setListener(null);
      this.transport.disconnect();
    }
  }
}
