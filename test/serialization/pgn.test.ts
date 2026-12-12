import { createGame } from '../../src/core/create-game.js';
import { ValidationError } from '../../src/core/errors.js';
import {
  createTimeline,
  getCurrentState,
  getPlayedActions,
  undoAction,
} from '../../src/replay/index.js';
import type { GameTimeline } from '../../src/replay/index.js';
import {
  createTimelineFromPgn,
  formatFen,
  formatPgn,
  formatPgnResult,
  parsePgn,
} from '../../src/serialization/index.js';
import { chessState } from '../support/chess-state.js';

const scholarsMate = 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#'.split(' ');

function playPgn(moves: readonly string[], header = ''): GameTimeline {
  return createTimelineFromPgn(`${header}\n${moves.join(' ')}`);
}

describe('formatPgn', () => {
  it('writes the seven tag roster, numbered moves and the result', () => {
    const pgn = formatPgn(playPgn(scholarsMate));

    expect(pgn).toBe(
      [
        '[Event "?"]',
        '[Site "?"]',
        '[Date "????.??.??"]',
        '[Round "?"]',
        '[White "?"]',
        '[Black "?"]',
        '[Result "1-0"]',
        '',
        '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',
        '',
      ].join('\n'),
    );
  });

  it('uses * while the game is going on and shows only the moves up to the shown state', () => {
    const undone = undoAction(playPgn(scholarsMate));
    const pgn = formatPgn(undone);

    expect(pgn).toContain('[Result "*"]');
    expect(pgn).toContain('3. Qh5 Nf6 *');
    expect(pgn).not.toContain('Qxf7');
  });

  it('writes an empty game as just the result', () => {
    expect(formatPgn(createTimeline(createGame()))).toMatch(/\n\n\*\n$/u);
  });

  it('writes the given tags and escapes quotes and backslashes', () => {
    const pgn = formatPgn(playPgn(['e4']), {
      tags: { White: 'Ada "A" \\ Lovelace', Event: 'Club Final', Opening: 'King Pawn' },
    });

    expect(pgn).toContain('[Event "Club Final"]');
    expect(pgn).toContain('[White "Ada \\"A\\" \\\\ Lovelace"]');
    expect(pgn.indexOf('[Opening "King Pawn"]')).toBeGreaterThan(pgn.indexOf('[Result'));
  });

  it('does not let tags override the result or the starting position', () => {
    const pgn = formatPgn(playPgn(['e4']), { tags: { Result: '1-0', FEN: 'x', SetUp: '9' } });

    expect(pgn).toContain('[Result "*"]');
    expect(pgn).not.toContain('FEN');
  });

  it('rejects tag names that are not valid', () => {
    expect(() => formatPgn(createTimeline(createGame()), { tags: { 'Bad Name': 'x' } })).toThrow(
      'Invalid PGN tag name',
    );
  });

  it('numbers from the starting position and marks black to move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const pgn = formatPgn(playPgn(['e5', 'Nf3'], `[SetUp "1"]\n[FEN "${fen}"]`));

    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(pgn).toContain('1... e5 2. Nf3 *');
  });

  it('wraps the move text at 80 columns', () => {
    const game =
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4 c6 cxb5 axb5 Nc3 Bb7';
    const pgn = formatPgn(playPgn(game.split(' ')));
    const lines = pgn.split('\n\n')[1]?.trim().split('\n') ?? [];

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.length <= 80)).toBe(true);
    expect(lines.join(' ')).toContain('12. cxb5 axb5 13. Nc3 Bb7');
  });

  it('keeps castling and captures in SAN', () => {
    const pgn = formatPgn(
      playPgn('e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Nxe4 Re1 Nd6 Bb3 Be7 d4 O-O'.split(' ')),
    );

    expect(pgn).toContain('4. O-O Nxe4');
    expect(pgn).toContain('7. d4 O-O');
  });

  it('keeps promotion and file disambiguation in SAN', () => {
    const fen = '8/P7/6k1/8/8/4K3/8/R6R w - - 0 1';
    const pgn = formatPgn(playPgn(['Rad1', 'Kg7', 'a8=Q'], `[SetUp "1"]\n[FEN "${fen}"]`));

    expect(pgn).toContain('1. Rad1 Kg7 2. a8=Q *');
  });

  it('refuses games that are not standard chess', () => {
    const state = chessState({
      pieces: [],
      activePlayer: 'white',
    });
    const odd = { ...state, board: { files: 10, ranks: 10 } };

    expect(() => formatPgn(createTimeline(odd))).toThrow('PGN supports standard chess only');
  });
});

describe('formatPgnResult', () => {
  it('maps every game result', () => {
    expect(formatPgnResult({ kind: 'active' })).toBe('*');
    expect(formatPgnResult({ kind: 'draw', reason: 'stalemate' })).toBe('1/2-1/2');
    expect(formatPgnResult({ kind: 'won', winner: 'white', reason: 'checkmate' })).toBe('1-0');
    expect(formatPgnResult({ kind: 'won', winner: 'black', reason: 'checkmate' })).toBe('0-1');
  });
});

describe('parsePgn', () => {
  it('reads tags, moves and the result', () => {
    const [game] = parsePgn('[Event "Test"]\n[White "A"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2\n');

    expect(game).toEqual({
      tags: { Event: 'Test', White: 'A' },
      moves: ['e4', 'e5', 'Nf3', 'Nc6'],
      result: '1/2-1/2',
    });
  });

  it('skips comments, variations, annotations and move numbers glued to moves', () => {
    const [game] = parsePgn(
      [
        '% an escape line',
        '[Event "x"]',
        '',
        '1.e4 {best by test} e5! ; rest of line',
        '2. Nf3 (2. f4 {gambit} exf4 (2... d5)) 2... Nc6?! $1 3... *',
      ].join('\n'),
    );

    expect(game?.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(game?.result).toBe('*');
  });

  it('reads several games', () => {
    const games = parsePgn(
      '[Event "one"]\n\n1. e4 1-0\n\n[Event "two"]\n\n1. d4 d5 0-1\n\n[Event "three"]\n\n*',
    );

    expect(games.map((game) => game.tags.Event)).toEqual(['one', 'two', 'three']);
    expect(games.map((game) => game.result)).toEqual(['1-0', '0-1', '*']);
    expect(games[2]?.moves).toEqual([]);
  });

  it('starts a new game after a result even without tags', () => {
    expect(parsePgn('1. e4 1-0 1. d4 0-1')).toHaveLength(2);
  });

  it('falls back to the Result tag and then to *', () => {
    expect(parsePgn('[Result "0-1"]\n\n1. e4')[0]?.result).toBe('0-1');
    expect(parsePgn('[Result "nonsense"]\n\n1. e4')[0]?.result).toBe('*');
    expect(parsePgn('1. e4')[0]?.result).toBe('*');
  });

  it('unescapes tag values', () => {
    const [game] = parsePgn('[White "Ada \\"A\\" \\\\ L"]\n\n*');

    expect(game?.tags.White).toBe('Ada "A" \\ L');
  });

  it('returns nothing for empty text', () => {
    expect(parsePgn('')).toEqual([]);
    expect(parsePgn('  \n ')).toEqual([]);
  });

  it('fails on broken tags, comments and variations', () => {
    expect(() => parsePgn('[Event Test]')).toThrow('Invalid PGN tag');
    expect(() => parsePgn('1. e4 {open')).toThrow('comment is not closed');
    expect(() => parsePgn('1. e4 (1. d4')).toThrow('variation is not closed');
  });
});

describe('createTimelineFromPgn', () => {
  it('plays the game and ends in the final position', () => {
    const timeline = playPgn(scholarsMate);

    expect(getPlayedActions(timeline)).toHaveLength(7);
    expect(getCurrentState(timeline).result).toEqual({
      kind: 'won',
      winner: 'white',
      reason: 'checkmate',
    });
  });

  it('accepts castling written with zeros and a parsed game object', () => {
    const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. 0-0 *');
    const timeline = createTimelineFromPgn(game ?? { tags: {}, moves: [], result: '*' });

    expect(getPlayedActions(timeline)).toHaveLength(7);
  });

  it('starts from the FEN tag', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const timeline = playPgn(['e4'], `[SetUp "1"]\n[FEN "${fen}"]`);

    expect(formatFen(getCurrentState(timeline))).toBe('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1');
  });

  it('round-trips through formatPgn', () => {
    const original = playPgn('d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7'.split(' '));
    const again = createTimelineFromPgn(formatPgn(original, { tags: { Event: 'RT' } }));

    expect(getCurrentState(again).history).toEqual(getCurrentState(original).history);
    expect(formatFen(getCurrentState(again))).toBe(formatFen(getCurrentState(original)));
  });

  it('round-trips a game that began from a custom position', () => {
    const header = '[SetUp "1"]\n[FEN "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"]';
    const original = playPgn(['O-O-O', 'O-O'], header);
    const again = createTimelineFromPgn(formatPgn(original));

    expect(formatFen(getCurrentState(again))).toBe(formatFen(getCurrentState(original)));
  });

  it('names the illegal move', () => {
    expect(() => playPgn(['e4', 'e5', 'Ke3'])).toThrow(ValidationError);
    expect(() => playPgn(['e4', 'e5', 'Ke3'])).toThrow(/PGN move 3 \(Ke3\) failed/u);
  });

  it('refuses text with several games', () => {
    expect(() => createTimelineFromPgn('1. e4 1-0 1. d4 0-1')).toThrow(
      'Expected exactly one PGN game, found 2',
    );
    expect(() => createTimelineFromPgn('')).toThrow('found 0');
  });
});
