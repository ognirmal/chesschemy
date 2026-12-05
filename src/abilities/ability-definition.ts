import type { AbilityAction, Coordinate, GameState, Piece } from '../core/types.js';
import type { EffectDefinition } from '../effects/effect-definition.js';
import type { GameEvent } from '../events/game-event.js';

export interface AbilityContext {
  readonly state: GameState;
  readonly source: Piece;
  readonly ability?: AbilityDefinition;
  readonly target?: Coordinate;
  readonly action?: AbilityAction;
  readonly event?: GameEvent;
}

export interface PassiveCaptureContext extends AbilityContext {
  readonly ability: AbilityDefinition;
  readonly attacker: Piece;
  readonly targetPiece: Piece;
}

export type AbilityKind = 'active' | 'passive' | 'triggered';

export type AbilityTargetDistance = 'chebyshev' | 'manhattan';

export type AbilityTargetOccupancy = 'any' | 'empty' | 'occupied' | 'enemy' | 'friendly';

export interface AbilityTargetRules {
  readonly required?: boolean;
  readonly range?: number;
  readonly distance?: AbilityTargetDistance;
  readonly includeSelf?: boolean;
  readonly occupancy?: AbilityTargetOccupancy;
  validate?(context: AbilityContext): boolean;
}

export interface AbilityDefinition {
  readonly id: string;
  readonly kind: AbilityKind;
  readonly displayName: string;
  readonly consumesTurn?: boolean;
  readonly allowsSelfCheck?: boolean;
  /** Resources spent to use this ability. */
  readonly cost?: Readonly<Record<string, number>>;
  /** Order among triggers reacting to one event. Lower runs first. Default 0. */
  readonly priority?: number;
  readonly target?: AbilityTargetRules;
  readonly effects: readonly EffectDefinition[];
  canActivate?(context: AbilityContext): boolean;
  shouldTrigger?(context: AbilityContext): boolean;
  resolveTarget?(context: AbilityContext): Coordinate | undefined;
  canCapture?(context: PassiveCaptureContext): boolean;
}
