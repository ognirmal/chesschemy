import { createGame } from '../../src/index.js';
import type { GameState } from '../../src/index.js';
import {
  acceptDraw,
  claimDraw,
  createMatch,
  declineDraw,
  deserializeMatch,
  flagTimeout,
  getRemainingTime,
  offerDraw,
  playMatchAction,
  resign,
  serializeMatch,
} from '../../src/match/index.js';
import type { Match } from '../../src/match/index.js';
import { createStandardMode } from '../../src/modes/index.js';
import { createVariantLibrary, kingOfTheHillMode } from '../../src/variants/index.js';
import { variantPosition } from '../support/perft.js';

function step(match: Match, move: string, now?: number): Match {
  const from = move.slice(0, 2);
  const to = move.slice(2);
  const piece = match.game.pieces.find(
    (candidate) =>
      candidate.position.file === from.charCodeAt(0) - 96 &&
      candidate.position.rank === Number(from[1]),
  );
  const result = playMatchAction(
    match,
    {
      kind: 'move',
      pieceId: piece?.id,
      to: { file: to.charCodeAt(0) - 96, rank: Number(to[1]) },
    },
    { playerId: match.game.turn.activePlayer, ...(now === undefined ? {} : { now }) },
  );
  if (!result.ok) {
    throw new Error(result.reason);
  }

  return result.match;
}

const timed = (game: GameState = createGame()): Match =>
  createMatch(game, { timeControl: { initialMs: 60_000, incrementMs: 2000 }, now: 1000 });

describe('clock', () => {
  it('charges the player who moved and adds the increment', () => {
    const match = step(timed(), 'e2e4', 11_000);

    expect(getRemainingTime(match, 'white', { now: 11_000 })).toBe(52_000);
    expect(getRemainingTime(match, 'black', { now: 16_000 })).toBe(55_000);
  });

  it('does not charge time within the delay', () => {
    const match = createMatch(createGame(), {
      timeControl: { initialMs: 10_000, delayMs: 3000 },
      now: 0,
    });

    expect(getRemainingTime(match, 'white', { now: 2000 })).toBe(10_000);
    expect(getRemainingTime(step(match, 'e2e4', 5000), 'white', { now: 5000 })).toBe(8000);
  });

  it('loses on time, and the late move is not played', () => {
    const late = playMatchAction(
      timed(),
      { kind: 'move', pieceId: 'white-pawn-5', to: { file: 5, rank: 4 } },
      { playerId: 'white', now: 61_000 },
    );

    expect(late).toMatchObject({ ok: false, code: 'time-expired' });
    expect(late.match.result).toEqual({ kind: 'won', winner: 'black', reason: 'timeout' });
    expect(late.match.game.history).toHaveLength(0);
  });

  it('draws when the opponent has nothing to win with', () => {
    const game = variantPosition(createStandardMode(), '4k3/8/8/8/8/8/4P3/4K3 w');

    expect(flagTimeout(timed(game), { now: 90_000 }).result.kind).toBe('draw');
    const hill = variantPosition(kingOfTheHillMode, '4k3/8/8/8/8/8/4P3/4K3 w');
    expect(flagTimeout(timed(hill), { now: 90_000 }).result.kind).toBe('won');
  });

  it('needs the time, and time cannot run backwards', () => {
    expect(() => createMatch(createGame(), { timeControl: { initialMs: 1000 } })).toThrow('now');
    expect(() => flagTimeout(timed(), { now: 0 })).toThrow('before the clock');
    expect(() => createMatch(createGame(), { timeControl: { initialMs: 0 }, now: 0 })).toThrow();
    expect(() =>
      createMatch(createGame(), { timeControl: { initialMs: 1, incrementMs: -1 }, now: 0 }),
    ).toThrow();
  });

  it('has no time without a clock', () => {
    const match = createMatch(createGame());

    expect(getRemainingTime(match, 'white', {})).toBeUndefined();
    expect(flagTimeout(match, {})).toBe(match);
  });
});

describe('resign and draw offers', () => {
  it('resigns in favour of the opponent and stops there', () => {
    const match = resign(timed(), 'black', { now: 6000 });

    expect(match.result).toEqual({ kind: 'won', winner: 'white', reason: 'resignation' });
    expect(getRemainingTime(match, 'white', { now: 999_999 })).toBe(55_000);
    expect(() => resign(match, 'white', { now: 7000 })).toThrow('ended');
  });

  it('lets the flag fall before a command', () => {
    expect(resign(timed(), 'black', { now: 99_000 }).result).toMatchObject({
      winner: 'black',
      reason: 'timeout',
    });
  });

  it('agrees a draw only when the opponent accepts', () => {
    const offered = offerDraw(createMatch(createGame()), 'white');

    expect(() => acceptDraw(offered, 'white')).toThrow('no draw offer');
    expect(() => offerDraw(offered, 'black')).toThrow('already');
    expect(() => offerDraw(offered, 'red')).toThrow('Unknown player');
    expect(acceptDraw(offered, 'black').result).toEqual({ kind: 'draw', reason: 'agreement' });
    expect(declineDraw(offered, 'black').drawOffer).toBeUndefined();
  });

  it('keeps an offer through the offerer’s move and drops it on the reply', () => {
    const moved = step(offerDraw(createMatch(createGame()), 'white'), 'e2e4');
    expect(moved.drawOffer?.by).toBe('white');

    expect(step(moved, 'e7e5').drawOffer).toBeUndefined();
  });

  it('allows claims only in modes that leave the draw to the players', () => {
    const mode = createStandardMode({ threefoldRepetition: 'claim' });
    let match = createMatch(createGame({ mode }));

    expect(() => claimDraw(match, 'white', 'threefold-repetition')).toThrow('does not allow');
    for (const move of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']) {
      match = step(match, move);
    }

    expect(() => claimDraw(match, 'black', 'threefold-repetition')).toThrow('your own turn');
    expect(() => claimDraw(match, 'white', 'fifty-move-rule')).toThrow('no fifty-move-rule');
    expect(claimDraw(match, 'white', 'threefold-repetition').result).toEqual({
      kind: 'draw',
      reason: 'threefold-repetition',
    });
  });
});

describe('saving a match', () => {
  it('round-trips through JSON', () => {
    const match = offerDraw(
      step(timed(createGame({ mode: kingOfTheHillMode })), 'e2e4', 3000),
      'white',
      {
        now: 4000,
      },
    );
    const saved = JSON.parse(JSON.stringify(serializeMatch(match))) as ReturnType<
      typeof serializeMatch
    >;
    const loaded = deserializeMatch(saved, { library: createVariantLibrary() });

    expect(serializeMatch(loaded)).toEqual(serializeMatch(match));
  });

  it('rejects a damaged save', () => {
    const saved = serializeMatch(timed());

    expect(() => deserializeMatch({ ...saved, version: 9 })).toThrow('version');
    expect(() =>
      deserializeMatch({ ...saved, result: { kind: 'won', winner: 'red', reason: 'x' } }),
    ).toThrow('result');
    expect(() => deserializeMatch({ ...saved, drawOffer: { by: 'red', ply: 0 } })).toThrow(
      'draw offer',
    );
    expect(() =>
      deserializeMatch({
        ...saved,
        clock: { control: { initialMs: 1 }, remainingMs: { white: -1 }, runningSince: 0 },
      }),
    ).toThrow('clock');
    expect(() => deserializeMatch({ ...saved, clock: {} as never })).toThrow('clock');
    expect(() => deserializeMatch({ ...saved, result: undefined as never })).toThrow('result');
  });
});
