import type { AbilityDefinition } from '../abilities/ability-definition.js';
import type {
  MoveCandidate,
  PieceBehaviorContext,
  MovementPattern,
} from '../movement/movement-pattern.js';

export interface PieceType {
  readonly id: string;
  readonly displayName: string;
  readonly setupRank?: SetupRank;
  readonly canMove?: boolean;
  readonly canCapture?: boolean;
  readonly movements?: readonly MovementPattern[];
  readonly abilities?: readonly AbilityDefinition[];
  generateMoves?(context: PieceBehaviorContext): readonly MoveCandidate[];
  getAbilities?(context: PieceBehaviorContext): readonly AbilityDefinition[];
  canMovePiece?(context: PieceBehaviorContext): boolean;
  canCapturePiece?(context: PieceBehaviorContext): boolean;
}

export interface DefinePieceConfig {
  readonly id: string;
  readonly displayName: string;
  readonly setupRank?: SetupRank;
  readonly canMove?: boolean;
  readonly canCapture?: boolean;
  readonly movements?: readonly MovementPattern[];
  readonly abilities?: readonly AbilityDefinition[];
  generateMoves?(context: PieceBehaviorContext): readonly MoveCandidate[];
  getAbilities?(context: PieceBehaviorContext): readonly AbilityDefinition[];
  canMovePiece?(context: PieceBehaviorContext): boolean;
  canCapturePiece?(context: PieceBehaviorContext): boolean;
}

export type SetupRank = 'backRank' | 'frontRank' | number;

export function definePiece(config: DefinePieceConfig): PieceType {
  const definition: PieceType = {
    id: config.id,
    displayName: config.displayName,
    ...(config.setupRank === undefined ? {} : { setupRank: config.setupRank }),
    canMove: config.canMove ?? true,
    canCapture: config.canCapture ?? true,
    movements: config.movements ?? [],
    ...(config.abilities === undefined ? {} : { abilities: config.abilities }),
  };

  if (config.generateMoves !== undefined) {
    definition.generateMoves = (context) => config.generateMoves?.(context) ?? [];
  }

  if (config.getAbilities !== undefined) {
    definition.getAbilities = (context) => config.getAbilities?.(context) ?? [];
  }

  if (config.canMovePiece !== undefined) {
    definition.canMovePiece = (context) => config.canMovePiece?.(context) ?? true;
  }

  if (config.canCapturePiece !== undefined) {
    definition.canCapturePiece = (context) => config.canCapturePiece?.(context) ?? true;
  }

  return definition;
}
