import type { GameState, PlayerId } from './types.js';

export function getActivePlayer(state: GameState): PlayerId {
  return state.turn.activePlayer;
}
