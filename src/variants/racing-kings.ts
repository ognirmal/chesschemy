import { getOpponent, ValidationError } from '../core/index.js';
import type { GameMode, GameSetup, GameState, Objective, Piece, PlayerId } from '../core/index.js';
import { createStandardMode, standardRules } from '../modes/index.js';
import { generateLegalMoves, isInCheck } from '../rules/index.js';
import { findKing, VARIANT_VERSION } from './shared.js';

function createRacingKingsSetup(): GameSetup {
  // Ranks 1 and 2: black on the a to d files, white mirrored on e to h.
  const ranks: readonly (readonly string[])[] = [
    ['queen', 'rook', 'bishop', 'knight'],
    ['king', 'rook', 'bishop', 'knight'],
  ];
  const pieces = ranks.flatMap((types, rankIndex) =>
    types.flatMap((typeId, index): Piece[] => {
      const rank = rankIndex + 1;
      return [
        { owner: 'black', file: index + 1 },
        { owner: 'white', file: 8 - index },
      ].map(({ owner, file }) => ({
        id: `${owner}-${typeId}-${String(rank)}`,
        typeId,
        owner,
        position: { file, rank },
      }));
    }),
  );
  const none = { kingSide: false, queenSide: false };

  return { pieces, data: { castlingRights: { white: none, black: none } } };
}

function hasFinished(state: GameState, playerId: PlayerId): boolean {
  return findKing(state, playerId)?.position.rank === state.board.ranks;
}

/** Black moves last, so it gets one reply when the white king finishes first. */
function canStillDraw(state: GameState, black: PlayerId): boolean {
  const king = findKing(state, black);
  return (
    state.turn.activePlayer === black &&
    generateLegalMoves(state, { playerId: black }).some(
      (move) => move.pieceId === king?.id && move.to.rank === state.board.ranks,
    )
  );
}

const race: Objective = {
  id: 'race',
  check: (state) => {
    const [white, black] = state.mode.players;
    const whiteFinished = hasFinished(state, white);

    if (hasFinished(state, black)) {
      return whiteFinished
        ? { kind: 'draw', reason: 'both-kings-finished' }
        : { kind: 'won', winner: black, reason: 'race' };
    }

    return whiteFinished && !canStillDraw(state, black)
      ? { kind: 'won', winner: white, reason: 'race' }
      : undefined;
  },
};

/** Racing Kings. No checks at all: the first king to reach the eighth rank wins. */
export const racingKingsMode: GameMode = createStandardMode({
  id: 'racing-kings',
  version: VARIANT_VERSION,
  displayName: 'Racing Kings',
  setup: createRacingKingsSetup,
  objectives: [race],
  insufficientMaterial: 'off',
  rules: {
    ...standardRules,
    isMoveAllowed: (state, move, next) => {
      const mover = state.pieces.find((piece) => piece.id === move.pieceId);
      return mover !== undefined && !isInCheck(next, getOpponent(state, mover.owner));
    },
    validateState: (state) => {
      standardRules.validateState?.(state);

      if (state.mode.players.some((playerId) => isInCheck(state, playerId))) {
        throw new ValidationError('Nobody may be in check in Racing Kings.');
      }
    },
    canStillWin: () => true,
  },
});
