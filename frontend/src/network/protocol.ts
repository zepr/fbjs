import type { BubbleColor } from '../core/types';

/** État d'un salon tel que sérialisé par fr.zepr.fb.arena.Slot.SlotState. */
export type SlotState = 'empty' | 'config' | 'join' | 'full' | 'run';

/** Couleurs disponibles pour un salon multijoueur. */
export type SlotColor = 'pink' | 'yellow' | 'red' | 'green' | 'blue';

/** Rôle d'un joueur tel que sérialisé par fr.zepr.fb.player.Player.Type. */
export type GamePlayerType = 'player' | 'cpu' | 'opponent';

/** Informations d'un salon (fr.zepr.fb.arena.SlotData). */
export interface SlotData {
  readonly id: number;
  readonly state: SlotState;
  readonly title?: string;
  readonly color?: SlotColor;
  readonly players: readonly string[];
}

/** Commandes envoyées vers /fb/multi/websocket/arena (fr.zepr.fb.arena.msg.ArenaRequest). */
export type ArenaClientMessage =
  | { readonly cmd: 'connect'; readonly name: string }
  | { readonly cmd: 'auth'; readonly name: string; readonly pass?: string; readonly anon: boolean }
  | { readonly cmd: 'list' }
  | { readonly cmd: 'own'; readonly idx: string }
  | {
      readonly cmd: 'set';
      readonly title: string;
      readonly color: SlotColor;
      readonly chain: boolean;
      readonly robot: boolean;
    }
  | { readonly cmd: 'join'; readonly idx: string }
  | { readonly cmd: 'dismiss' }
  | { readonly cmd: 'start' };

export type ArenaAckCommand =
  | 'connect'
  | 'auth'
  | 'own'
  | 'set'
  | 'join'
  | 'dismiss'
  | 'start';

/** Acquittement retourné par ArenaHandler (fr.zepr.fb.arena.msg.ArenaAck). */
export interface ArenaAckMessage {
  readonly cmd: ArenaAckCommand;
  readonly success: boolean;
  readonly message?: string;
}

/** Réponse broadcast Arena list (fr.zepr.fb.arena.msg.ArenaResponse). */
export interface ArenaListMessage {
  readonly cmd: 'list';
  readonly payload: readonly SlotData[];
}

/** Réponse broadcast Arena update (fr.zepr.fb.arena.msg.ArenaResponse). */
export interface ArenaUpdateMessage {
  readonly cmd: 'update';
  readonly payload: SlotData;
}

export type ArenaServerMessage = ArenaAckMessage | ArenaListMessage | ArenaUpdateMessage;

/** Description d'un joueur dans le message `config` de GameHandler. */
export interface GamePlayerConfig {
  readonly token: string;
  readonly name: string;
  readonly type: GamePlayerType;
}

/** Configuration complète d'une partie (réseau, solo ou locale). */
export interface GameConfig {
  readonly players: readonly GamePlayerConfig[];
  readonly currentBall: BubbleColor;
  readonly nextBall: BubbleColor;
  readonly pattern: readonly string[];
  readonly chain: boolean;
  readonly seed?: number;
  readonly level?: number;
  readonly soloLevels?: readonly (readonly string[])[];
}

/** Commandes envoyées vers le serveur /fb/multi/websocket/game (GameRequest). */
export type GameServerRequest =
  | { readonly type: 'srv::'; readonly cmd: 'connect'; readonly token: string }
  | { readonly type: 'srv::'; readonly cmd: 'lost'; readonly token: string };

/** Actions gameplay relayées par GameHandler entre clients. */
export interface FirePeerMessage {
  readonly action: 'fire';
  readonly token: string;
  readonly direction: number;
  readonly nextBall: BubbleColor;
  readonly newLine: string | null;
  readonly upLine: string | null;
}

export interface SendPeerMessage {
  readonly action: 'send';
  readonly token: string;
  readonly dispatch: Readonly<Record<string, number>>;
}

export interface ConfirmPeerMessage {
  readonly action: 'confirm';
  readonly token: string;
  readonly count: number;
}

export type GamePeerMessage = FirePeerMessage | SendPeerMessage | ConfirmPeerMessage;

/** Tout message sortant sur un GameTransport. */
export type GameOutgoingMessage = GameServerRequest | GamePeerMessage;

/** Messages serveur reçus sur /fb/multi/websocket/game (GameResponse). */
export interface GameConfigServerMessage {
  readonly cmd: 'config';
  readonly chain: boolean;
  readonly players: readonly GamePlayerConfig[];
  readonly currentBall: BubbleColor;
  readonly nextBall: BubbleColor;
  readonly pattern: readonly string[];
  readonly seed?: number;
}

export interface GameStartServerMessage {
  readonly cmd: 'start';
}

export interface GameVictoryServerMessage {
  readonly cmd: 'victory';
  readonly token: string;
}

export interface GameDefeatServerMessage {
  readonly cmd: 'defeat';
  readonly token: string;
}

export interface GameDisconnectedServerMessage {
  readonly cmd: 'disconnected';
  readonly token: string;
}

export interface GameCloseMessage {
  readonly cmd: 'close';
}

export type GameServerMessage =
  | GameConfigServerMessage
  | GameStartServerMessage
  | GameVictoryServerMessage
  | GameDefeatServerMessage
  | GameDisconnectedServerMessage
  | GameCloseMessage;

export type GameIncomingMessage = GameServerMessage | GamePeerMessage;

/** Type guard permettant de distinguer un message peer d'un message serveur. */
export function isGamePeerMessage(msg: GameIncomingMessage): msg is GamePeerMessage {
  return 'action' in msg;
}
