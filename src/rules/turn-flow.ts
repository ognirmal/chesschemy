import { getOpponent } from '../core/mode.js';
import type { GameState } from '../core/types.js';
import { tickPieceStatuses } from '../statuses/status-effect.js';

/** Passes the turn: the ending player's statuses tick and the opponent starts. */
export function endTurn(state: GameState): GameState {
  const previous = state.turn.activePlayer;
  const hasStatuses = state.pieces.some(
    (piece) => piece.owner === previous && piece.state !== undefined,
  );

  const next: GameState = {
    ...state,
    pieces: hasStatuses
      ? state.pieces.map((piece) => (piece.owner === previous ? tickPieceStatuses(piece) : piece))
      : state.pieces,
    turn: {
      activePlayer: getOpponent(state, previous),
      number: previous === state.mode.players[1] ? state.turn.number + 1 : state.turn.number,
      actionsTaken: 0,
      halfMoveClock: state.turn.halfMoveClock,
      resources: { ...state.mode.turn?.resources },
    },
  };

  return state.mode.turn?.startTurn?.(next) ?? next;
}
