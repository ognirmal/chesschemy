import { setImmediate } from 'node:timers/promises';

import { applyAction, createGame, getLegalActions, parseFen } from '../../src/index.js';
import type { GameMode, GameState } from '../../src/index.js';

/**
 * Counts the leaf nodes of the game tree, playing every action for real so that
 * drops and variant endings count. It yields between subtrees so a deep search
 * never starves the test runner.
 */
export async function perft(state: GameState, depth: number): Promise<number> {
  const actions = getLegalActions(state);
  if (depth === 1) {
    return actions.length;
  }

  if (depth === 3) {
    await setImmediate();
  }

  let total = 0;
  for (const action of actions) {
    total += await perft(applyAction(state, action), depth - 1);
  }

  return total;
}

/**
 * A variant game from the piece placement, side to move and en passant fields of a
 * FEN. Castling is off unless `data` says otherwise.
 */
export function variantPosition(
  mode: GameMode,
  fen: string,
  data: Readonly<Record<string, unknown>> = {},
): GameState {
  const [placement = '', side = 'w'] = fen.split(' ');
  // Ids follow parseFen: owner-type-file-rank.
  const pieces = placement.split('/').flatMap((rankText, rankIndex) => {
    const rank = 8 - rankIndex;
    let file = 1;
    return (rankText.match(/./gu) ?? []).flatMap((char) => {
      if (/[1-8]/u.test(char)) {
        file += Number(char);
        return [];
      }

      const typeId = typeIds[char.toLowerCase()] ?? char;
      const owner = char === char.toUpperCase() ? 'white' : 'black';
      const piece = {
        id: `${owner}-${typeId}-${String(file)}-${String(rank)}`,
        typeId,
        owner,
        position: { file, rank },
      };
      file += 1;
      return [piece];
    });
  });
  const none = { kingSide: false, queenSide: false };

  return createGame({
    mode,
    setup: {
      pieces,
      activePlayer: side === 'w' ? 'white' : 'black',
      data: { castlingRights: { white: none, black: none }, ...data },
    },
  });
}

/** The standard starting position, for comparing variants with chess. */
export const standardStart = parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

const typeIds: Readonly<Record<string, string>> = {
  b: 'bishop',
  k: 'king',
  n: 'knight',
  p: 'pawn',
  q: 'queen',
  r: 'rook',
};
