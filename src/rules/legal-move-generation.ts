import type { GameState, PlayerId, Move } from '../core/types.js';
import { generatePseudoLegalMoves } from '../movement/standard-move-generation.js';
import { applyMove } from './apply-move.js';
import { isInCheck } from './attack-detection.js';
import { generateCastlingMoves } from './castling.js';

export interface LegalMoveGenerationOptions {
  readonly playerId?: PlayerId;
}

export function generateLegalMoves(
  state: GameState,
  options: LegalMoveGenerationOptions = {},
): readonly Move[] {
  const playerId = options.playerId ?? state.turn.activePlayer;

  return [
    ...generatePseudoLegalMoves(state, { playerId }),
    ...generateCastlingMoves(state, playerId),
  ].filter((move) => {
    const nextState = applyMove(state, move);
    return !isInCheck(nextState, playerId);
  });
}
