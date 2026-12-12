import { createGame, makeMove } from '../../src/index.js';
import { parseAction, submitAction } from '../../src/server/index.js';
import { createDropAction, crazyhouseMode } from '../../src/variants/index.js';

const e4 = { kind: 'move', pieceId: 'white-pawn-5', to: { file: 5, rank: 4 } };

describe('parseAction', () => {
  it('accepts built-in and custom actions', () => {
    expect(parseAction(e4)).toEqual({ ok: true, action: e4 });
    expect(parseAction({ kind: 'pass' }).ok).toBe(true);
    const drop = createDropAction('knight', 'f3');
    expect(parseAction(drop)).toEqual({ ok: true, action: drop });
  });

  it.each([
    ['nothing', undefined],
    ['a string', 'e4'],
    ['an array', [e4]],
    ['a class instance', new Date()],
    ['no kind', { to: { file: 1, rank: 1 } }],
    ['an extra field', { ...e4, data: { cheat: true } }],
    ['a fractional square', { ...e4, to: { file: 5.5, rank: 4 } }],
    ['a square with extra keys', { ...e4, to: { file: 5, rank: 4, extra: 1 } }],
    ['a huge id', { ...e4, pieceId: 'x'.repeat(10_000) }],
    ['a bad castle side', { ...e4, castleSide: 'left' }],
    ['prototype keys', JSON.parse('{"kind":"drop","data":{"__proto__":{"a":1}}}')],
    ['deep data', { kind: 'drop', data: { a: { b: { c: { d: { e: 1 } } } } } }],
    ['wide data', { kind: 'drop', data: { list: new Array(100).fill(1) } }],
    [
      'a throwing getter',
      {
        get kind(): string {
          throw new Error('boom');
        },
      },
    ],
  ])('rejects %s without throwing', (_name, input) => {
    expect(parseAction(input).ok).toBe(false);
  });
});

describe('submitAction', () => {
  const game = createGame();

  it('applies a legal action from the right player', () => {
    const result = submitAction(game, e4, { playerId: 'white', expectedPly: 0 });

    expect(result.ok && result.state.turn.activePlayer).toBe('black');
  });

  it.each([
    ['not-your-turn', e4, { playerId: 'black' }],
    ['stale', e4, { playerId: 'white', expectedPly: 3 }],
    ['invalid-input', { kind: 'move', to: 'e4' }, { playerId: 'white' }],
    ['illegal', { ...e4, to: { file: 5, rank: 5 } }, { playerId: 'white' }],
    ['illegal', { kind: 'teleport' }, { playerId: 'white' }],
    ['illegal', { kind: 'pass' }, { playerId: 'white' }],
  ])('answers %s', (code, input, options) => {
    expect(submitAction(game, input, options)).toMatchObject({ ok: false, code });
  });

  it('refuses actions after the game has ended', () => {
    const mated = ['f3', 'e5', 'g4', 'Qh4#'].reduce((state, move) => makeMove(state, move), game);

    expect(submitAction(mated, e4, { playerId: 'white' })).toMatchObject({ code: 'game-over' });
  });

  it('applies a custom action of a variant', () => {
    const captured = ['e4', 'd5', 'exd5', 'Qxd5'].reduce(
      (state, move) => makeMove(state, move),
      createGame({ mode: crazyhouseMode }),
    );

    expect(submitAction(captured, createDropAction('pawn', 'e4'), { playerId: 'white' }).ok).toBe(
      true,
    );
  });
});
