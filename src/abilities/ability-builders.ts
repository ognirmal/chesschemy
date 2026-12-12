import { isSameCoordinate } from '../core/coordinates.js';
import type { Coordinate } from '../core/types.js';
import type { EffectDefinition } from '../effects/effect-definition.js';
import { getEventSquare } from '../events/event-targets.js';
import type { EventSquare } from '../events/event-targets.js';
import type { GameEvent } from '../events/game-event.js';
import type { AbilityDefinition, AbilityTargetRules } from './ability-definition.js';
import type { Condition } from './conditions.js';

interface AbilityOptions {
  readonly id: string;
  readonly displayName: string;
  /** Resources spent to use the ability. */
  readonly cost?: Readonly<Record<string, number>>;
  readonly allowsSelfCheck?: boolean;
  readonly target?: AbilityTargetRules;
  readonly effects: readonly EffectDefinition[];
}

export interface ActiveAbilityOptions extends AbilityOptions {
  /** The ability can only be used while this holds. */
  readonly when?: Condition;
  /** Set to false for a free action that leaves the turn running. */
  readonly consumesTurn?: boolean;
}

export interface TriggeredAbilityOptions extends AbilityOptions {
  /** The kind of event that can trigger the ability. */
  readonly on: GameEvent['kind'];
  /** The ability only triggers while this holds. */
  readonly when?: Condition;
  /** The square of the event used as the ability target. */
  readonly targetFrom?: EventSquare;
  /** Order among triggers reacting to one event. Lower runs first. Default 0. */
  readonly priority?: number;
}

export interface CapturePreventionOptions {
  readonly id: string;
  readonly displayName: string;
  /** `self` shields the source. `allies` shields the other pieces of its owner. */
  readonly of: 'self' | 'allies';
  /** For `allies`: how far away they are shielded, by king-step distance. Default 1. */
  readonly within?: number;
  /** Only attackers of these piece types are stopped. Default: all of them. */
  readonly by?: readonly string[];
}

/** An ability a player uses on their turn. */
export function createActiveAbility(options: ActiveAbilityOptions): AbilityDefinition {
  const { when, ...rest } = options;

  return {
    ...rest,
    kind: 'active',
    ...(when === undefined ? {} : { canActivate: when }),
  };
}

/** An ability that runs by itself when an event of kind `on` happens. */
export function createTriggeredAbility(options: TriggeredAbilityOptions): AbilityDefinition {
  const { on, when, targetFrom, ...rest } = options;

  return {
    ...rest,
    kind: 'triggered',
    shouldTrigger: (context) => context.event?.kind === on && (when?.(context) ?? true),
    ...(targetFrom === undefined
      ? {}
      : {
          resolveTarget: (context: Parameters<typeof getEventSquare>[0]): Coordinate | undefined =>
            getEventSquare(context, targetFrom),
        }),
  };
}

/** A passive ability that makes captures of some pieces illegal. */
export function createCapturePrevention(options: CapturePreventionOptions): AbilityDefinition {
  const within = options.within ?? 1;

  return {
    id: options.id,
    kind: 'passive',
    displayName: options.displayName,
    effects: [],
    canCapture: ({ source, attacker, targetPiece }) => {
      if (
        attacker.owner === source.owner ||
        (options.by !== undefined && !options.by.includes(attacker.typeId))
      ) {
        return true;
      }

      const isShielded =
        options.of === 'self'
          ? targetPiece.id === source.id
          : targetPiece.owner === source.owner &&
            targetPiece.id !== source.id &&
            getDistance(source.position, targetPiece.position) <= within;

      return !isShielded;
    },
  };
}

function getDistance(left: Coordinate, right: Coordinate): number {
  return isSameCoordinate(left, right)
    ? 0
    : Math.max(Math.abs(left.file - right.file), Math.abs(left.rank - right.rank));
}
