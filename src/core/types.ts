import type { GameMode } from './mode.js';
import type { RandomState } from './random.js';

export type PlayerId = string;

export interface Coordinate {
  readonly file: number;
  readonly rank: number;
}

export interface BoardSpec {
  readonly files: number;
  readonly ranks: number;
  /** Holes: no piece may stand on or slide through these squares. */
  readonly blocked?: readonly Coordinate[];
}

export interface Piece {
  readonly id: string;
  readonly typeId: string;
  readonly owner: PlayerId;
  readonly position: Coordinate;
  readonly state?: Record<string, unknown>;
}

/** A window in which one player must answer before play continues. */
export interface Reaction {
  readonly player: PlayerId;
  readonly actionKinds: readonly string[];
  readonly reason: string;
  /** What happens to the interrupted turn once the window closes. */
  readonly resume?: 'continue' | 'end';
}

export interface TurnState {
  readonly activePlayer: PlayerId;
  readonly number: number;
  readonly actionsTaken: number;
  readonly halfMoveClock: number;
  readonly resources: Readonly<Record<string, number>>;
  readonly awaiting?: Reaction;
}

export interface GameState {
  /** The rules of this game. Saved games store only its id and version. */
  readonly mode: GameMode;
  readonly board: BoardSpec;
  readonly pieces: readonly Piece[];
  readonly turn: TurnState;
  /** JSON data owned by the mode. The core never reads it. */
  readonly data: Readonly<Record<string, unknown>>;
  readonly history: readonly Action[];
  /** How often each position has occurred, used for repetition rules. */
  readonly positions: Readonly<Record<string, number>>;
  readonly result: GameResult;
  /** The random sequence of a seeded game. Absent when the game has no seed. */
  readonly random?: RandomState;
}

export type GameResult =
  | { readonly kind: 'active' }
  | { readonly kind: 'draw'; readonly reason: string }
  | { readonly kind: 'won'; readonly winner: PlayerId; readonly reason: string };

/** One thing a player chooses to do. Modes may add their own kinds. */
export interface Action {
  readonly kind: string;
  readonly pieceId?: string;
  readonly abilityId?: string;
  readonly target?: Coordinate;
  readonly to?: Coordinate;
  readonly promotionTypeId?: string;
  readonly castleSide?: CastlingSide;
  readonly data?: Readonly<Record<string, unknown>>;
}

export type CastlingSide = 'kingSide' | 'queenSide';

export interface CastlingRights {
  readonly kingSide: boolean;
  readonly queenSide: boolean;
}

export interface MoveAction extends Action {
  readonly kind: 'move';
  readonly pieceId: string;
  readonly to: Coordinate;
}

/** A second piece that moves as part of the same move, such as a castling rook. */
export interface CompanionMove {
  readonly pieceId: string;
  readonly to: Coordinate;
}

export interface Move extends MoveAction {
  readonly from: Coordinate;
  readonly capturePieceId?: string;
  /** Set when the captured piece does not stand on the destination. */
  readonly captureSquare?: Coordinate;
  readonly companion?: CompanionMove;
}

export interface AbilityAction extends Action {
  readonly kind: 'ability';
  readonly pieceId: string;
  readonly abilityId: string;
  readonly target?: Coordinate;
}
