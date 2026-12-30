import { isValidSeed } from '../core/rng';
import { isBubbleColor } from '../core/types';
import type {
  ArenaAckCommand,
  ArenaServerMessage,
  GameIncomingMessage,
  GamePlayerConfig,
  GamePlayerType,
  SlotColor,
  SlotData,
  SlotState,
} from './protocol';

const SLOT_STATES: readonly SlotState[] = ['empty', 'config', 'join', 'full', 'run'];
const SLOT_COLORS: readonly SlotColor[] = ['pink', 'yellow', 'red', 'green', 'blue'];
const ACK_COMMANDS: readonly ArenaAckCommand[] = [
  'connect',
  'auth',
  'own',
  'set',
  'join',
  'dismiss',
  'start',
];
const PLAYER_TYPES: readonly GamePlayerType[] = ['player', 'cpu', 'opponent'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isSlotState(value: unknown): value is SlotState {
  return typeof value === 'string' && SLOT_STATES.includes(value as SlotState);
}

export function isSlotColor(value: unknown): value is SlotColor {
  return typeof value === 'string' && SLOT_COLORS.includes(value as SlotColor);
}

function isAckCommand(value: unknown): value is ArenaAckCommand {
  return typeof value === 'string' && ACK_COMMANDS.includes(value as ArenaAckCommand);
}

function isPlayerType(value: unknown): value is GamePlayerType {
  return typeof value === 'string' && PLAYER_TYPES.includes(value as GamePlayerType);
}

export function parseSlotData(raw: unknown): SlotData | null {
  if (!isRecord(raw)) {
    return null;
  }

  const id = raw['id'];
  const state = raw['state'];
  const rawPlayers = raw['players'];
  const players = rawPlayers === undefined ? [] : rawPlayers;

  if (typeof id !== 'number' || !Number.isInteger(id) || !isSlotState(state) || !isStringArray(players)) {
    return null;
  }

  const title = raw['title'];
  const color = raw['color'];

  const slot: {
    id: number;
    state: SlotState;
    players: string[];
    title?: string;
    color?: SlotColor;
  } = {
    id,
    state,
    players,
  };

  if (typeof title === 'string') {
    slot.title = title;
  }
  if (isSlotColor(color)) {
    slot.color = color;
  }

  return slot;
}

/** Parse et valide un message JSON provenant de /fb/multi/websocket/arena. */
export function parseArenaServerMessage(rawJson: string): ArenaServerMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  const cmd = parsed['cmd'];

  if (cmd === 'list') {
    const payload = parsed['payload'];
    if (!Array.isArray(payload)) {
      return null;
    }
    const slots: SlotData[] = [];
    for (const item of payload) {
      const slot = parseSlotData(item);
      if (!slot) {
        return null;
      }
      slots.push(slot);
    }
    return { cmd: 'list', payload: slots };
  }

  if (cmd === 'update') {
    const slot = parseSlotData(parsed['payload']);
    if (!slot) {
      return null;
    }
    return { cmd: 'update', payload: slot };
  }

  if (isAckCommand(cmd)) {
    const success = parsed['success'];
    if (typeof success !== 'boolean') {
      return null;
    }
    const message = parsed['message'];
    if (typeof message === 'string') {
      return { cmd, success, message };
    }
    return { cmd, success };
  }

  return null;
}

function parseGamePlayerConfig(raw: unknown): GamePlayerConfig | null {
  if (!isRecord(raw)) {
    return null;
  }
  const token = raw['token'];
  const name = raw['name'];
  const type = raw['type'];

  if (typeof token !== 'string' || typeof name !== 'string' || !isPlayerType(type)) {
    return null;
  }

  return { token, name, type };
}

/** Parse et valide un message JSON provenant de /fb/multi/websocket/game. */
export function parseGameIncomingMessage(rawJson: string): GameIncomingMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  // Messages serveur (Gson inclut toujours les champs primitifs par défaut dans GameResponse)
  const cmd = parsed['cmd'];
  if (typeof cmd === 'string') {
    switch (cmd) {
      case 'config': {
        const chain = parsed['chain'];
        const currentBall = parsed['currentBall'];
        const nextBall = parsed['nextBall'];
        const pattern = parsed['pattern'];
        const rawPlayers = parsed['players'];

        if (
          typeof chain !== 'boolean' ||
          !isBubbleColor(currentBall) ||
          !isBubbleColor(nextBall) ||
          !isStringArray(pattern) ||
          !Array.isArray(rawPlayers)
        ) {
          return null;
        }

        const players: GamePlayerConfig[] = [];
        for (const rawPlayer of rawPlayers) {
          const player = parseGamePlayerConfig(rawPlayer);
          if (!player) {
            return null;
          }
          players.push(player);
        }

        const configMsg: {
          cmd: 'config';
          chain: boolean;
          players: GamePlayerConfig[];
          currentBall: typeof currentBall;
          nextBall: typeof nextBall;
          pattern: string[];
          seed?: number;
        } = {
          cmd: 'config',
          chain,
          players,
          currentBall,
          nextBall,
          pattern,
        };

        const rawSeed = parsed['seed'];
        if (isValidSeed(rawSeed)) {
          configMsg.seed = rawSeed;
        }

        return configMsg;
      }
      case 'start':
        return { cmd: 'start' };
      case 'victory': {
        const token = parsed['token'];
        return typeof token === 'string' ? { cmd: 'victory', token } : null;
      }
      case 'defeat': {
        const token = parsed['token'];
        return typeof token === 'string' ? { cmd: 'defeat', token } : null;
      }
      case 'disconnected': {
        const token = parsed['token'];
        return typeof token === 'string' ? { cmd: 'disconnected', token } : null;
      }
      case 'close':
        return { cmd: 'close' };
      default:
        return null;
    }
  }

  // Messages gameplay relayés entre pairs
  const action = parsed['action'];
  const token = parsed['token'];
  if (typeof action !== 'string' || typeof token !== 'string') {
    return null;
  }

  switch (action) {
    case 'fire': {
      const direction = parsed['direction'];
      const nextBall = parsed['nextBall'];
      const newLine = parsed['newLine'];
      const upLine = parsed['upLine'];

      if (typeof direction !== 'number' || !isBubbleColor(nextBall)) {
        return null;
      }
      if (newLine !== null && newLine !== undefined && typeof newLine !== 'string') {
        return null;
      }
      if (upLine !== null && upLine !== undefined && typeof upLine !== 'string') {
        return null;
      }

      return {
        action: 'fire',
        token,
        direction,
        nextBall,
        newLine: typeof newLine === 'string' ? newLine : null,
        upLine: typeof upLine === 'string' ? upLine : null,
      };
    }
    case 'send': {
      const rawDispatch = parsed['dispatch'];
      if (!isRecord(rawDispatch)) {
        return null;
      }
      const dispatch: Record<string, number> = {};
      for (const [key, value] of Object.entries(rawDispatch)) {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
          return null;
        }
        dispatch[key] = value;
      }
      return { action: 'send', token, dispatch };
    }
    case 'confirm': {
      const count = parsed['count'];
      if (typeof count !== 'number' || !Number.isInteger(count)) {
        return null;
      }
      return { action: 'confirm', token, count };
    }
    default:
      return null;
  }
}
