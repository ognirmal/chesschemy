import type { Coordinate, GameState, Piece } from '../core/types.js';

export interface MovementContext {
  readonly state: GameState;
  readonly piece: Piece;
}

export type PieceBehaviorContext = MovementContext;

export interface MoveCandidate {
  readonly to: Coordinate;
  /** Whether this move needs a capture, forbids it, or allows both (default). */
  readonly capture?: 'never' | 'only' | 'optional';
  /** Where the captured piece stands, when it is not on the destination. */
  readonly captureSquare?: Coordinate;
  readonly promotionTypeId?: string;
}

export type Offset = readonly [number, number];

export type DirectionSet = 'orthogonal' | 'diagonal' | 'all';

export interface MovementPattern {
  readonly id: string;
  generateTargets(context: MovementContext): readonly Coordinate[];
  /** Optional fast answer to whether `square` is among the targets. */
  reaches?(context: MovementContext, square: Coordinate): boolean;
}
