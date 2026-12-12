import { ValidationError } from '../core/errors.js';
import { createGame } from '../core/create-game.js';
import type { GameResult, GameState } from '../core/types.js';
import { formatSan, parseSan } from '../modes/standard/san.js';
import { standardMode } from '../modes/standard/standard-mode.js';
import {
  createTimeline,
  getCurrentState,
  getPlayedActions,
  getStateAt,
  recordAction,
} from '../replay/timeline.js';
import type { GameTimeline } from '../replay/timeline.js';
import { toMoveAction } from '../rules/apply-move.js';
import { generateLegalMoves } from '../rules/legal-move-generation.js';
import { formatFen, parseFen, STARTING_FEN } from './fen.js';

export type PgnResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/** One game as written in a PGN file. Comments, variations and annotations are dropped. */
export interface PgnGame {
  readonly tags: Readonly<Record<string, string>>;
  /** The moves in SAN, without move numbers or check marks. */
  readonly moves: readonly string[];
  readonly result: PgnResult;
}

export interface FormatPgnOptions {
  /** Extra tags such as `Event`, `White` or `Date`. `Result`, `SetUp` and `FEN` are set for you. */
  readonly tags?: Readonly<Record<string, string>>;
}

const rosterTags = ['Event', 'Site', 'Date', 'Round', 'White', 'Black'] as const;
const rosterDefaults: Readonly<Record<string, string>> = {
  Event: '?',
  Site: '?',
  Date: '????.??.??',
  Round: '?',
  White: '?',
  Black: '?',
};
const lineWidth = 80;
const results = new Set<string>(['1-0', '0-1', '1/2-1/2', '*']);

/** The PGN result marker for a game result: `1-0`, `0-1`, `1/2-1/2` or `*` while it is still going. */
export function formatPgnResult(result: GameResult): PgnResult {
  if (result.kind === 'draw') {
    return '1/2-1/2';
  }

  if (result.kind === 'won') {
    return result.winner === 'white' ? '1-0' : '0-1';
  }

  return '*';
}

/**
 * Writes the moves played so far (up to the shown state) as one PGN game.
 * Standard chess only. A game that began from another position gets `SetUp` and
 * `FEN` tags.
 */
export function formatPgn(timeline: GameTimeline, options: FormatPgnOptions = {}): string {
  const initial = getStateAt(timeline, 0);
  if (initial.mode.id !== standardMode.id) {
    // A variant written as plain PGN would be replayed under the wrong rules.
    throw new ValidationError(`PGN supports standard chess only, not mode ${initial.mode.id}.`);
  }

  const initialFen = getFenOrThrow(initial);
  const result = formatPgnResult(getCurrentState(timeline).result);

  const tags: [string, string][] = [];
  const given = options.tags ?? {};
  for (const name of rosterTags) {
    tags.push([name, given[name] ?? rosterDefaults[name] ?? '?']);
  }

  tags.push(['Result', result]);
  if (initialFen !== STARTING_FEN) {
    tags.push(['SetUp', '1'], ['FEN', initialFen]);
  }

  const reserved = new Set<string>([...rosterTags, 'Result', 'SetUp', 'FEN']);
  for (const [name, value] of Object.entries(given)) {
    if (!reserved.has(name)) {
      tags.push([name, value]);
    }
  }

  const header = tags.map(([name, value]) => `[${formatTagName(name)} "${escapeTagValue(value)}"]`);
  const movetext = wrapTokens([...formatMoveTokens(timeline, initial), result]);
  return `${header.join('\n')}\n\n${movetext}\n`;
}

/**
 * Reads every game in a PGN text. Comments (`{}` and `;`), variations (`()`),
 * numeric annotation glyphs (`$1`) and `!?` marks are skipped. Moves are not
 * checked here: use `createTimelineFromPgn` to play them.
 */
export function parsePgn(text: string): readonly PgnGame[] {
  const games: PgnGame[] = [];
  let tags: Record<string, string> = {};
  let moves: string[] = [];
  let result: PgnResult | undefined;

  const finish = (): void => {
    if (result !== undefined || moves.length > 0 || Object.keys(tags).length > 0) {
      games.push({ tags, moves, result: result ?? asResult(tags.Result) ?? '*' });
    }

    tags = {};
    moves = [];
    result = undefined;
  };

  const tagPattern = /\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]/uy;
  let index = 0;

  while (index < text.length) {
    const char = text.charAt(index);

    if (/\s/u.test(char)) {
      index += 1;
    } else if (char === '[') {
      if (result !== undefined || moves.length > 0) {
        finish();
      }

      tagPattern.lastIndex = index;
      const match = tagPattern.exec(text);
      if (match === null) {
        throw new ValidationError(`Invalid PGN tag at character ${String(index)}.`);
      }

      tags[match[1] ?? ''] = unescapeTagValue(match[2] ?? '');
      index = tagPattern.lastIndex;
    } else if (char === '{') {
      const end = text.indexOf('}', index);
      if (end === -1) {
        throw new ValidationError('PGN comment is not closed.');
      }

      index = end + 1;
    } else if (char === ';' || (char === '%' && isLineStart(text, index))) {
      const end = text.indexOf('\n', index);
      index = end === -1 ? text.length : end + 1;
    } else if (char === '(') {
      index = skipVariation(text, index);
    } else {
      const start = index;
      while (index < text.length && !/[\s{};([]/u.test(text.charAt(index))) {
        index += 1;
      }

      const token = text.slice(start, index);
      if (token.startsWith('$')) {
        continue;
      }

      const marker = token.replace(/^\d+\.+/u, '');
      if (results.has(token)) {
        result = token as PgnResult;
        finish();
      } else if (marker !== '') {
        moves.push(marker.replace(/[!?]+$/u, ''));
      }
    }
  }

  finish();
  return games;
}

/**
 * Plays a PGN game from its start (the `FEN` tag, or the standard position) and
 * returns the timeline. Text with more than one game is refused: use `parsePgn`
 * and pass the game you want. An illegal move names its position.
 */
export function createTimelineFromPgn(pgn: string | PgnGame): GameTimeline {
  const game = typeof pgn === 'string' ? getSingleGame(pgn) : pgn;
  const fen = game.tags.FEN;
  let timeline = createTimeline(fen === undefined ? createGame() : parseFen(fen));

  for (const [index, san] of game.moves.entries()) {
    const state = getCurrentState(timeline);
    try {
      timeline = recordAction(timeline, toMoveAction(parseSan(state, san)));
    } catch (error) {
      if (error instanceof ValidationError) {
        throw new ValidationError(
          `PGN move ${String(index + 1)} (${san}) failed: ${error.message}`,
        );
      }

      throw error;
    }
  }

  return timeline;
}

function getSingleGame(text: string): PgnGame {
  const games = parsePgn(text);
  const [game] = games;

  if (games.length !== 1 || game === undefined) {
    throw new ValidationError(
      `Expected exactly one PGN game, found ${String(games.length)}. Use parsePgn to pick one.`,
    );
  }

  return game;
}

function getFenOrThrow(initial: GameState): string {
  try {
    return formatFen(initial);
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new ValidationError(`PGN supports standard chess only: ${error.message}`);
    }

    throw error;
  }
}

function formatMoveTokens(timeline: GameTimeline, initial: GameState): string[] {
  const tokens: string[] = [];
  let state = initial;

  for (const [index, action] of getPlayedActions(timeline).entries()) {
    const move = generateLegalMoves(state).find(
      (candidate) =>
        candidate.pieceId === action.pieceId &&
        candidate.to.file === action.to?.file &&
        candidate.to.rank === action.to.rank &&
        candidate.promotionTypeId === action.promotionTypeId &&
        candidate.castleSide === action.castleSide,
    );
    if (move === undefined) {
      throw new ValidationError(`PGN supports standard moves only: action ${String(index + 1)}.`);
    }

    if (state.turn.activePlayer === 'white') {
      tokens.push(`${String(state.turn.number)}.`);
    } else if (index === 0) {
      tokens.push(`${String(state.turn.number)}...`);
    }

    tokens.push(formatSan(state, move));
    state = getStateAt(timeline, index + 1);
  }

  return tokens;
}

function wrapTokens(tokens: readonly string[]): string {
  const lines: string[] = [];
  let line = '';

  for (const token of tokens) {
    if (line !== '' && line.length + 1 + token.length > lineWidth) {
      lines.push(line);
      line = token;
    } else {
      line = line === '' ? token : `${line} ${token}`;
    }
  }

  lines.push(line);
  return lines.join('\n');
}

function skipVariation(text: string, start: number): number {
  let depth = 0;

  for (let index = start; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }

  throw new ValidationError('PGN variation is not closed.');
}

function isLineStart(text: string, index: number): boolean {
  return index === 0 || text.charAt(index - 1) === '\n';
}

function asResult(value: string | undefined): PgnResult | undefined {
  return value !== undefined && results.has(value) ? (value as PgnResult) : undefined;
}

function formatTagName(name: string): string {
  if (!/^[A-Za-z0-9_]+$/u.test(name)) {
    throw new ValidationError(`Invalid PGN tag name: ${name}`);
  }

  return name;
}

function escapeTagValue(value: string): string {
  return value.replace(/[\\"]/gu, '\\$&').replace(/[\r\n]+/gu, ' ');
}

function unescapeTagValue(value: string): string {
  return value.replace(/\\(.)/gu, '$1');
}
