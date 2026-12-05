import { getOpponent } from '../core/mode.js';
import type { Objective } from '../core/mode.js';
import { isSameCoordinate } from '../core/coordinates.js';
import type { Coordinate, GameResult, GameState, Piece, PlayerId } from '../core/types.js';
import { isRoyalPiece } from '../pieces/piece-type.js';
import { hasLegalAction } from './actions.js';
import { isInCheck } from './attack-detection.js';
import { getPositionKey } from './position-key.js';

/** The result of a position: the first objective that returns one wins. */
export function evaluateObjectives(state: GameState): GameResult {
  for (const objective of state.mode.objectives) {
    const result = objective.check(state);
    if (result !== undefined) {
      return result;
    }
  }

  return { kind: 'active' };
}

export const checkmate: Objective = {
  id: 'checkmate',
  check: (state) =>
    isStuck(state) && isInCheck(state)
      ? { kind: 'won', winner: getOpponent(state, state.turn.activePlayer), reason: 'checkmate' }
      : undefined,
};

export const stalemate: Objective = {
  id: 'stalemate',
  check: (state) =>
    isStuck(state) && !isInCheck(state) ? { kind: 'draw', reason: 'stalemate' } : undefined,
};

export const royalCaptured: Objective = {
  id: 'royal-captured',
  check: (state) =>
    loseWhen(state, 'royal-captured', (playerId) =>
      state.pieces.every((piece) => piece.owner !== playerId || !isRoyalPiece(state, piece)),
    ),
};

export const eliminated: Objective = {
  id: 'eliminated',
  check: (state) =>
    loseWhen(state, 'eliminated', (playerId) =>
      state.pieces.every((piece) => piece.owner !== playerId),
    ),
};

export function reachSquare(
  squares: readonly Coordinate[],
  qualifies: (state: GameState, piece: Piece) => boolean = () => true,
): Objective {
  return {
    id: 'reach-square',
    check: (state) => {
      const winner = state.pieces.find(
        (piece) =>
          squares.some((square) => isSameCoordinate(square, piece.position)) &&
          qualifies(state, piece),
      );

      return winner === undefined
        ? undefined
        : { kind: 'won', winner: winner.owner, reason: 'reach-square' };
    },
  };
}

export const fiftyMoveRule: Objective = {
  id: 'fifty-move-rule',
  check: (state) =>
    state.turn.halfMoveClock >= 100 ? { kind: 'draw', reason: 'fifty-move-rule' } : undefined,
};

export const threefoldRepetition: Objective = {
  id: 'threefold-repetition',
  check: (state) =>
    state.turn.actionsTaken === 0 && (state.positions[getPositionKey(state)] ?? 0) >= 3
      ? { kind: 'draw', reason: 'threefold-repetition' }
      : undefined,
};

/** At the start of a turn, with nothing the player can do. */
function isStuck(state: GameState): boolean {
  return (
    state.turn.awaiting === undefined &&
    state.turn.actionsTaken === 0 &&
    !hasLegalAction(state, state.turn.activePlayer)
  );
}

function loseWhen(
  state: GameState,
  reason: string,
  hasLost: (playerId: PlayerId) => boolean,
): GameResult | undefined {
  const losers = state.mode.players.filter(hasLost);
  const [loser] = losers;

  if (loser === undefined) {
    return undefined;
  }

  return losers.length > 1
    ? { kind: 'draw', reason }
    : { kind: 'won', winner: getOpponent(state, loser), reason };
}
