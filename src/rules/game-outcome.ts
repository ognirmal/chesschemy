import { getOpponent } from '../core/mode.js';
import type { GameResult, GameState, PlayerId } from '../core/types.js';
import { hasLegalAction } from './actions.js';
import { isInCheck } from './attack-detection.js';

export type GameOutcome =
  | { readonly kind: 'active' }
  | { readonly kind: 'checkmate'; readonly winner: PlayerId; readonly loser: PlayerId }
  | { readonly kind: 'stalemate'; readonly player: PlayerId }
  | { readonly kind: 'insufficientMaterial' };

export function getResult(state: GameState): GameResult {
  return state.result;
}

export function isCheckmate(
  state: GameState,
  playerId: PlayerId = state.turn.activePlayer,
): boolean {
  return isInCheck(state, playerId) && !hasLegalAction(state, playerId);
}

export function isStalemate(
  state: GameState,
  playerId: PlayerId = state.turn.activePlayer,
): boolean {
  return !isInCheck(state, playerId) && !hasLegalAction(state, playerId);
}

/** Bare kings, one minor piece, or two bishops on the same square colour. */
export function isInsufficientMaterial(state: GameState): boolean {
  const others = state.pieces.filter((piece) => piece.typeId !== 'king');
  const [first, second] = others;

  if (first === undefined) {
    return true;
  }

  if (second === undefined) {
    return first.typeId === 'bishop' || first.typeId === 'knight';
  }

  return (
    others.length === 2 &&
    others.every((piece) => piece.typeId === 'bishop') &&
    (first.position.file + first.position.rank) % 2 ===
      (second.position.file + second.position.rank) % 2
  );
}

/** The chess view of a position: checkmate, stalemate or insufficient material. */
export function getGameOutcome(state: GameState): GameOutcome {
  const playerId = state.turn.activePlayer;

  if (!hasLegalAction(state, playerId)) {
    return isInCheck(state, playerId)
      ? { kind: 'checkmate', winner: getOpponent(state, playerId), loser: playerId }
      : { kind: 'stalemate', player: playerId };
  }

  return isInsufficientMaterial(state) ? { kind: 'insufficientMaterial' } : { kind: 'active' };
}
