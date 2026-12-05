import type { GameState, Move, PlayerId } from '../core/types.js';
import { generatePseudoLegalMoves } from '../movement/move-generation.js';
import { performMove } from './apply-move.js';
import { isInCheck } from './attack-detection.js';

export interface LegalMoveGenerationOptions {
  readonly playerId?: PlayerId;
}

export function generateLegalMoves(
  state: GameState,
  options: LegalMoveGenerationOptions = {},
): readonly Move[] {
  const playerId = options.playerId ?? state.turn.activePlayer;
  const rules = state.mode.rules;
  const keepsRoyals = rules?.protectsRoyals !== false;

  const moves = [
    ...generatePseudoLegalMoves(state, { playerId }),
    ...(rules?.generateExtraMoves?.(state, playerId) ?? []),
  ].filter((move) => {
    if (!keepsRoyals && rules.isMoveAllowed === undefined) {
      return true;
    }

    const next = performMove(state, move).state;
    return (
      (rules?.isMoveAllowed?.(state, move, next) ?? true) &&
      !(keepsRoyals && isInCheck(next, playerId))
    );
  });

  return rules?.filterMoves?.(state, moves, playerId) ?? moves;
}
