import { stableStringify } from '../core/stable-json.js';
import type { GameState } from '../core/types.js';

/** Identifies a position for repetition rules. */
export function getPositionKey(state: GameState): string {
  return state.mode.rules?.getPositionKey?.(state) ?? getDefaultPositionKey(state);
}

export function getDefaultPositionKey(
  state: GameState,
  data: GameState['data'] = state.data,
): string {
  const pieces = state.pieces
    .map(
      (piece) =>
        `${piece.typeId}:${piece.owner}:${String(piece.position.file)},${String(piece.position.rank)}` +
        (piece.state === undefined ? '' : stableStringify(piece.state)),
    )
    .sort();

  return `${state.turn.activePlayer}|${pieces.join(';')}|${stableStringify(data)}`;
}
