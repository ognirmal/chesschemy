import { coordinateKey } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import type { GameMode } from '../core/mode.js';
import type {
  Action,
  BoardSpec,
  Coordinate,
  GameResult,
  GameState,
  Piece,
  PlayerId,
  TurnState,
} from '../core/types.js';
import { getLegalActions } from '../rules/actions.js';
import { isInCheck } from '../rules/attack-detection.js';

/**
 * Everything one player may be told. It is plain JSON with no history, repetition
 * counts or random seed, so it is safe to send to that player's browser.
 */
export interface PlayerView {
  readonly playerId: PlayerId;
  readonly mode: { readonly id: string; readonly version: string };
  readonly board: BoardSpec;
  readonly pieces: readonly Piece[];
  /** Set while the player cannot see the whole board. */
  readonly visibleSquares?: readonly Coordinate[];
  readonly turn: TurnState;
  /** How many actions have been played. */
  readonly ply: number;
  readonly data: Readonly<Record<string, unknown>>;
  readonly result: GameResult;
  readonly inCheck: boolean;
  /** Empty unless this player is the one to act. */
  readonly legalActions: readonly Action[];
}

/** Whether players of this mode see only part of the game. */
export function isHiddenInformationMode(mode: GameMode): boolean {
  return mode.rules?.getVisibleSquares !== undefined;
}

/** The game as one player sees it. Hidden information is revealed once it is over. */
export function getPlayerView(state: GameState, playerId: PlayerId): PlayerView {
  if (!state.mode.players.includes(playerId)) {
    throw new ValidationError(`Unknown player: ${playerId}`);
  }

  const active = state.result.kind === 'active';
  const hidden = active && isHiddenInformationMode(state.mode);
  const squares = hidden
    ? (state.mode.rules?.getVisibleSquares?.(state, playerId) ?? [])
    : undefined;
  const visible = squares === undefined ? undefined : new Set(squares.map(coordinateKey));
  const actor = state.turn.awaiting?.player ?? state.turn.activePlayer;

  return {
    playerId,
    mode: { id: state.mode.id, version: state.mode.version },
    board: state.board,
    pieces:
      visible === undefined
        ? state.pieces
        : state.pieces.filter((piece) => visible.has(coordinateKey(piece.position))),
    ...(squares === undefined ? {} : { visibleSquares: uniqueSquares(squares) }),
    // The half-move clock would tell that an unseen capture or pawn move happened.
    turn: hidden ? { ...state.turn, halfMoveClock: 0 } : state.turn,
    ply: state.history.length,
    data: hidden ? {} : state.data,
    result: state.result,
    inCheck: !hidden && isInCheck(state, playerId),
    legalActions: active && actor === playerId ? getLegalActions(state) : [],
  };
}

function uniqueSquares(squares: readonly Coordinate[]): readonly Coordinate[] {
  return [...new Map(squares.map((square) => [coordinateKey(square), square])).values()];
}
