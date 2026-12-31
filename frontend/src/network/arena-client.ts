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

const INITIAL_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 15000;

/** Client WebSocket typé pour le lobby Arena (/fb/multi/websocket/arena). */
export class ArenaWebSocketClient {
  private socket: WebSocket | null = null;
  private readonly handlers: ArenaClientHandlers;
  private desiredPath: string | null = null;
  private manualDisconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;

  constructor(handlers: ArenaClientHandlers) {
    this.handlers = handlers;
  }

  connect(path = '/fb/multi/websocket/arena'): void {
    this.desiredPath = path;
    this.manualDisconnect = false;
    this.clearReconnectTimer();
    this.openSocket(path);
  }

  reconnectNow(): void {
    if (this.manualDisconnect || this.desiredPath === null) {
      return;
    }
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.clearReconnectTimer();
    this.openSocket(this.desiredPath);
  }

  private openSocket(path: string): void {
    this.closeCurrentSocket();

    const socket = new WebSocket(buildWebSocketUrl(path));
    this.socket = socket;

    socket.addEventListener('open', () => {
      if (this.socket !== socket) {
        return;
      }
      this.reconnectAttempt = 0;
      this.handlers.onOpen?.();
    });

    socket.addEventListener('close', () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      this.handlers.onClose?.();
      this.scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      if (this.socket !== socket) {
        return;
      }
      this.handlers.onError?.('Impossible de contacter le serveur Arena.');
    });

    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (this.socket !== socket || typeof event.data !== 'string') {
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

  private scheduleReconnect(): void {
    if (this.manualDisconnect || this.desiredPath === null || this.reconnectTimer !== null) {
      return;
    }
    const delay = Math.min(
      INITIAL_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempt,
      MAX_RECONNECT_DELAY_MS,
    );
    this.reconnectAttempt++;
    const path = this.desiredPath;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualDisconnect && this.desiredPath === path) {
        this.openSocket(path);
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeCurrentSocket(): void {
    if (this.socket) {
      const current = this.socket;
      this.socket = null;
      current.close();
    }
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
    this.manualDisconnect = true;
    this.desiredPath = null;
    this.clearReconnectTimer();
    this.closeCurrentSocket();
  }
}
