import type { Engine } from '../engine/engine';
import { Sprite, TextSprite } from '../engine/sprites';
import type { GameScreenContract } from '../engine/types';
import type { GameTransport } from '../network/game-transport';
import type { GameConfig, GameIncomingMessage } from '../network/protocol';
import { GameScreen } from './game-screen';

/** Écran d'attente multijoueur pendant la synchronisation WebSocket. */
export class ConnectScreen implements GameScreenContract {
  private readonly token: string;
  private readonly transport: GameTransport;
  private readonly onNotify: (message: string) => void;

  private statusShadow: TextSprite | null = null;
  private statusText: TextSprite | null = null;
  private config: GameConfig | null = null;
  private handedOff = false;

  constructor(token: string, transport: GameTransport, onNotify: (message: string) => void) {
    this.token = token;
    this.transport = transport;
    this.onNotify = onNotify;
  }

  init(engine: Engine): void {
    engine.setBackgroundColor('#660066');

    const logo = engine.addSprite(new Sprite(engine.getImage('/fb_logo.png'), 20, 4, 1));
    logo.setZoom(0.5);

    this.statusShadow = engine.addSprite(new TextSprite('Connexion... ', 'black', '20px Arial', 264, 264, 1));
    this.statusText = engine.addSprite(new TextSprite('Connexion... ', 'white', '20px Arial', 260, 260, 2));

    this.transport.setListener((msg: GameIncomingMessage) => {
      this.handleMessage(msg, engine);
    });
    this.transport.connect(this.token, '/fb/multi/websocket/game');
  }

  update(): void {
    // Attente passive des événements WebSocket
  }

  private handleMessage(msg: GameIncomingMessage, engine: Engine): void {
    if ('action' in msg) {
      return;
    }

    switch (msg.cmd) {
      case 'config':
        this.config = {
          chain: msg.chain,
          currentBall: msg.currentBall,
          nextBall: msg.nextBall,
          pattern: msg.pattern,
          players: msg.players,
          ...(msg.seed !== undefined ? { seed: msg.seed } : {}),
        };
        this.statusShadow?.setText('Connexion... OK');
        this.statusText?.setText('Connexion... OK');

        engine.addSprite(
          new TextSprite('En attente des autres joueurs... ', 'black', '20px Arial', 264, 304, 1),
        );
        engine.addSprite(
          new TextSprite('En attente des autres joueurs... ', 'white', '20px Arial', 260, 300, 2),
        );
        break;
      case 'start':
        if (this.config) {
          this.handedOff = true;
          engine.start(new GameScreen(this.config, this.transport, this.onNotify));
        }
        break;
      case 'close':
        this.onNotify('Connexion au serveur de jeu fermée.');
        engine.leave();
        break;
      default:
        break;
    }
  }

  dispose(): void {
    if (!this.handedOff) {
      this.transport.setListener(null);
      this.transport.disconnect();
    }
  }
}
