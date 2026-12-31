import { buildWebSocketUrl } from './arena-client';
import { parseGameIncomingMessage } from './parsers';
import type { GameIncomingMessage, GameOutgoingMessage } from './protocol';

export type GameMessageListener = (message: GameIncomingMessage) => void;

/** Abstraction commune pour les modes Solo, Local et Réseau. */
export interface GameTransport {
  connect(token: string, servicePath: string): void;
  setListener(listener: GameMessageListener | null): void;
  send(message: GameOutgoingMessage): void;
  disconnect(): void;
}

/** Transport réseau WebSocket vers /fb/multi/websocket/game. */
export class WebSocketGameTransport implements GameTransport {
  private socket: WebSocket | null = null;
  private listener: GameMessageListener | null = null;

  connect(token: string, servicePath = '/fb/multi/websocket/game'): void {
    this.disconnect();

    const socket = new WebSocket(buildWebSocketUrl(servicePath));
    this.socket = socket;

    socket.addEventListener('open', () => {
      this.send({
        type: 'srv::',
        cmd: 'connect',
        token,
      });
    });

    socket.addEventListener('close', () => {
      if (this.socket === socket) {
        this.socket = null;
        this.listener?.({ cmd: 'close' });
      }
    });

    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (typeof event.data !== 'string') {
        return;
      }
      const parsed = parseGameIncomingMessage(event.data);
      if (parsed) {
        this.listener?.(parsed);
      } else {
        console.warn('Message Game ignoré (format invalide) :', event.data);
      }
    });
  }

  setListener(listener: GameMessageListener | null): void {
    this.listener = listener;
  }

  send(message: GameOutgoingMessage): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  disconnect(): void {
    if (this.socket) {
      const current = this.socket;
      this.socket = null;
      current.close();
    }
  }
}

/** Transport hors-ligne pour le mode Solo. */
export class SoloGameTransport implements GameTransport {
  private listener: GameMessageListener | null = null;

  connect(): void {
    // Aucune connexion requise en solo
  }

  setListener(listener: GameMessageListener | null): void {
    this.listener = listener;
  }

  send(message: GameOutgoingMessage): void {
    if ('cmd' in message && message.cmd === 'lost') {
      this.listener?.({ cmd: 'defeat', token: '1' });
    }
  }

  disconnect(): void {
    this.listener = null;
  }
}

/** Transport hors-ligne pour le mode Local (2 joueurs / vs CPU / 2 CPU). */
export class LocalGameTransport implements GameTransport {
  private listener: GameMessageListener | null = null;

  connect(): void {
    // Aucune connexion requise en local
  }

  setListener(listener: GameMessageListener | null): void {
    this.listener = listener;
  }

  send(message: GameOutgoingMessage): void {
    if ('cmd' in message && message.cmd === 'lost') {
      const winner = message.token === '1' ? '2' : '1';
      this.listener?.({ cmd: 'victory', token: winner });
    }
  }

  disconnect(): void {
    this.listener = null;
  }
}
