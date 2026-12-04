import type { Coordinate, GameState, Piece } from '../core/types.js';

export interface MovementContext {
  readonly state: GameState;
  readonly piece: Piece;
}

export type PieceBehaviorContext = MovementContext;

export interface MoveCandidate {
  readonly to: Coordinate;
}

export type Offset = readonly [number, number];

export type DirectionSet = 'orthogonal' | 'diagonal' | 'all';

export interface MovementPattern {
  readonly id: string;
  generateTargets(context: MovementContext): readonly Coordinate[];
}
