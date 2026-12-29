import { parseArenaServerMessage } from './parsers';
import type { ArenaClientMessage, ArenaServerMessage } from './protocol';

export interface ArenaClientHandlers {
  readonly onOpen?: () => void;
  readonly onClose?: () => void;
  readonly onError?: (message: string) => void;
  readonly onMessage: (msg: ArenaServerMessage) => void;
}

export function buildWebSocketUrl(path: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}

/** Client WebSocket typé pour le lobby Arena (/fb/multi/websocket/arena). */
export class ArenaWebSocketClient {
  private socket: WebSocket | null = null;
  private readonly handlers: ArenaClientHandlers;

  constructor(handlers: ArenaClientHandlers) {
    this.handlers = handlers;
  }

  connect(path = '/fb/multi/websocket/arena'): void {
    this.disconnect();

    const socket = new WebSocket(buildWebSocketUrl(path));
    this.socket = socket;

    socket.addEventListener('open', () => {
      this.handlers.onOpen?.();
    });

    socket.addEventListener('close', () => {
      if (this.socket === socket) {
        this.socket = null;
      }
      this.handlers.onClose?.();
    });

    socket.addEventListener('error', () => {
      this.handlers.onError?.('Impossible de contacter le serveur Arena.');
    });

    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (typeof event.data !== 'string') {
        return;
      }
      const parsed = parseArenaServerMessage(event.data);
      if (parsed) {
        this.handlers.onMessage(parsed);
      } else {
        console.warn('Message Arena ignoré (format invalide) :', event.data);
      }
    });
  }

  send(message: ArenaClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.handlers.onError?.('Connexion au serveur non disponible.');
      return false;
    }
    this.socket.send(JSON.stringify(message));
    return true;
  }

  disconnect(): void {
    if (this.socket) {
      const current = this.socket;
      this.socket = null;
      current.close();
    }
  }
}
