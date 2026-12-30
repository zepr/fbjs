import { describe, expect, it } from 'vitest';
import { parseArenaServerMessage, parseGameIncomingMessage } from '../parsers';

describe('network/parsers — ArenaHandler compatibility', () => {
  it('parse les acquittements connect/auth/own/set/join/dismiss/start', () => {
    expect(
      parseArenaServerMessage('{"cmd":"connect","success":true,"message":"uuid-123"}'),
    ).toEqual({ cmd: 'connect', success: true, message: 'uuid-123' });

    expect(
      parseArenaServerMessage('{"cmd":"own","success":false,"message":"Already taken"}'),
    ).toEqual({ cmd: 'own', success: false, message: 'Already taken' });

    expect(parseArenaServerMessage('{"cmd":"set","success":true}')).toEqual({
      cmd: 'set',
      success: true,
    });
  });

  it('parse list et update produits par SlotData', () => {
    const listMsg = parseArenaServerMessage(
      JSON.stringify({
        cmd: 'list',
        payload: [
          { id: 0, state: 'empty', players: [] },
          { id: 1, state: 'join', title: 'Test', color: 'green', players: ['Alice', 'Bender'] },
        ],
      }),
    );
    expect(listMsg).toEqual({
      cmd: 'list',
      payload: [
        { id: 0, state: 'empty', players: [] },
        { id: 1, state: 'join', title: 'Test', color: 'green', players: ['Alice', 'Bender'] },
      ],
    });

    const updateMsg = parseArenaServerMessage(
      JSON.stringify({
        cmd: 'update',
        payload: { id: 0, state: 'config', players: ['Bob'] },
      }),
    );
    expect(updateMsg).toEqual({
      cmd: 'update',
      payload: { id: 0, state: 'config', players: ['Bob'] },
    });

    const emptyUpdateWithoutPlayers = parseArenaServerMessage(
      JSON.stringify({
        cmd: 'update',
        payload: { id: 0, state: 'empty' },
      }),
    );
    expect(emptyUpdateWithoutPlayers).toEqual({
      cmd: 'update',
      payload: { id: 0, state: 'empty', players: [] },
    });
  });

  it('rejette les messages Arena malformés', () => {
    expect(parseArenaServerMessage('not-json')).toBeNull();
    expect(parseArenaServerMessage('{"cmd":"unknown","success":true}')).toBeNull();
    expect(parseArenaServerMessage('{"cmd":"update","payload":{"id":"bad"}}')).toBeNull();
    expect(parseArenaServerMessage('{"cmd":"update","payload":{"id":0,"state":"empty","players":"bad"}}')).toBeNull();
  });
});

describe('network/parsers — GameHandler compatibility', () => {
  it('parse un message config avec ou sans seed (compatibilité ancien serveur)', () => {
    const basePayload = {
      cmd: 'config',
      chain: true,
      currentBall: 3,
      nextBall: 7,
      pattern: ['12345678', '1234567'],
      players: [
        { token: 'p1', name: 'Alice', type: 'player' },
        { token: 'p2', name: 'Bender', type: 'cpu' },
      ],
    };

    expect(parseGameIncomingMessage(JSON.stringify(basePayload))).toEqual(basePayload);

    expect(parseGameIncomingMessage(JSON.stringify({ ...basePayload, seed: 123456 }))).toEqual({
      ...basePayload,
      seed: 123456,
    });

    expect(parseGameIncomingMessage(JSON.stringify({ ...basePayload, seed: 0 }))).toEqual({
      ...basePayload,
      seed: 0,
    });

    // Une seed invalide est ignorée silencieusement (repli sur Math.random)
    expect(parseGameIncomingMessage(JSON.stringify({ ...basePayload, seed: 'invalid' }))).toEqual(
      basePayload,
    );
    expect(parseGameIncomingMessage(JSON.stringify({ ...basePayload, seed: -5 }))).toEqual(
      basePayload,
    );
  });

  it('parse start, victory, defeat et disconnected (avec champs primitifs par défaut de Gson)', () => {
    expect(
      parseGameIncomingMessage('{"cmd":"start","chain":false,"currentBall":0,"nextBall":0}'),
    ).toEqual({ cmd: 'start' });

    expect(
      parseGameIncomingMessage('{"cmd":"victory","token":"p1","chain":false,"currentBall":0,"nextBall":0}'),
    ).toEqual({ cmd: 'victory', token: 'p1' });

    expect(
      parseGameIncomingMessage('{"cmd":"disconnected","token":"uuid-abc","chain":false,"currentBall":0,"nextBall":0}'),
    ).toEqual({ cmd: 'disconnected', token: 'uuid-abc' });
  });

  it('parse les messages gameplay relayés entre pairs (fire, send, confirm)', () => {
    expect(
      parseGameIncomingMessage(
        JSON.stringify({
          action: 'fire',
          token: 'p1',
          direction: -15,
          nextBall: 4,
          newLine: null,
          upLine: '00300000',
        }),
      ),
    ).toEqual({
      action: 'fire',
      token: 'p1',
      direction: -15,
      nextBall: 4,
      newLine: null,
      upLine: '00300000',
    });

    expect(
      parseGameIncomingMessage(
        JSON.stringify({
          action: 'send',
          token: 'p1',
          dispatch: { p2: 2, p3: 1 },
        }),
      ),
    ).toEqual({
      action: 'send',
      token: 'p1',
      dispatch: { p2: 2, p3: 1 },
    });

    expect(
      parseGameIncomingMessage(
        JSON.stringify({ action: 'confirm', token: 'p2', count: 2 }),
      ),
    ).toEqual({ action: 'confirm', token: 'p2', count: 2 });
  });

  it('rejette les messages gameplay invalides', () => {
    expect(parseGameIncomingMessage('{"action":"fire","token":"p1","direction":0,"nextBall":9}')).toBeNull();
    expect(parseGameIncomingMessage('{"action":"send","token":"p1","dispatch":{"p2":-1}}')).toBeNull();
  });
});
