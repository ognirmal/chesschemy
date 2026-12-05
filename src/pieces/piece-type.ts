import type { AbilityDefinition } from '../abilities/ability-definition.js';
import type { GameMode } from '../core/mode.js';
import type { Coordinate, GameState, Piece } from '../core/types.js';
import type {
  MoveCandidate,
  PieceBehaviorContext,
  MovementPattern,
} from '../movement/movement-pattern.js';

export interface PieceType {
  readonly id: string;
  readonly displayName: string;
  readonly setupRank?: SetupRank;
  /** Losing or exposing a royal piece matters: check and checkmate apply to it. */
  readonly royal?: boolean;
  /** Free labels. The tag `immune` blocks statuses and effects. */
  readonly tags?: readonly string[];
  readonly canMove?: boolean;
  readonly canCapture?: boolean;
  readonly movements?: readonly MovementPattern[];
  readonly abilities?: readonly AbilityDefinition[];
  generateMoves?(context: PieceBehaviorContext): readonly MoveCandidate[];
  /** Overrides how attacks are detected, for pieces that capture differently. */
  attacksSquare?(context: PieceBehaviorContext, square: Coordinate): boolean;
  getAbilities?(context: PieceBehaviorContext): readonly AbilityDefinition[];
  canMovePiece?(context: PieceBehaviorContext): boolean;
  canCapturePiece?(context: PieceBehaviorContext): boolean;
}

export type DefinePieceConfig = PieceType;

export type SetupRank = 'backRank' | 'frontRank' | number;

export function definePiece(config: DefinePieceConfig): PieceType {
  return {
    ...config,
    canMove: config.canMove ?? true,
    canCapture: config.canCapture ?? true,
    movements: config.movements ?? [],
  };
}

const typeIndexes = new WeakMap<GameMode, ReadonlyMap<string, PieceType>>();

export function getPieceType(state: GameState, typeId: string): PieceType | undefined {
  let index = typeIndexes.get(state.mode);
  if (index === undefined) {
    index = new Map(state.mode.pieceTypes.map((type) => [type.id, type]));
    typeIndexes.set(state.mode, index);
  }

  return index.get(typeId);
}

export function isRoyalPiece(state: GameState, piece: Piece): boolean {
  return getPieceType(state, piece.typeId)?.royal === true;
}

export function hasPieceTag(state: GameState, piece: Piece, tag: string): boolean {
  return getPieceType(state, piece.typeId)?.tags?.includes(tag) === true;
}

/** Immune pieces cannot receive statuses or be changed by effects. */
export function isImmunePiece(state: GameState, piece: Piece): boolean {
  return hasPieceTag(state, piece, 'immune');
}
