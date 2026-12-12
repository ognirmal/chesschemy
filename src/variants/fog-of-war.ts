import { ValidationError } from '../core/index.js';
import type { Coordinate, GameMode, GameState, PlayerId } from '../core/index.js';
import {
  createStandardMode,
  standardRules,
  validateCastlingRights,
  validateEnPassantTarget,
} from '../modes/index.js';
import { generateLegalMoves, royalCaptured } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

/** A player sees their own pieces and every square those pieces can move to. */
function getVisibleSquares(state: GameState, playerId: PlayerId): readonly Coordinate[] {
  return [
    ...state.pieces.filter((piece) => piece.owner === playerId).map((piece) => piece.position),
    ...generateLegalMoves(state, { playerId }).flatMap((move) =>
      move.captureSquare === undefined ? [move.to] : [move.to, move.captureSquare],
    ),
  ];
}

function validateFogState(state: GameState): void {
  const kingCounts = state.mode.players.map(
    (playerId) =>
      state.pieces.filter((piece) => piece.owner === playerId && piece.typeId === 'king').length,
  );
  if (kingCounts.some((count) => count > 1) || kingCounts.every((count) => count === 0)) {
    throw new ValidationError('Fog of war needs one king per player until one is captured.');
  }

  validateCastlingRights(state);
  validateEnPassantTarget(state);
}

/**
 * Fog of war. Nobody is told about check, and the game is won by capturing the
 * king. Show each player `getPlayerView`, never the whole state.
 */
export const fogOfWarMode: GameMode = createStandardMode({
  id: 'fog-of-war',
  version: VARIANT_VERSION,
  displayName: 'Fog of War',
  objectives: [royalCaptured],
  insufficientMaterial: 'off',
  rules: {
    ...standardRules,
    protectsRoyals: false,
    // Castling is allowed through attacked squares: refusing would reveal the attacker.
    isRoyalThreatened: () => false,
    getVisibleSquares,
    validateState: validateFogState,
    canStillWin: () => true,
  },
});
