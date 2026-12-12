/*
 * The JSON shape of a game mode. Everything here is plain data: ids, numbers,
 * squares and names of blocks. No field holds code.
 */

export type DirectionSetSpec = 'orthogonal' | 'diagonal' | 'all';

export type OffsetSpec = readonly [number, number];

export type DirectionsSpec = DirectionSetSpec | readonly OffsetSpec[];

export type MovementSpec =
  | { readonly type: 'slider'; readonly directions: DirectionsSpec; readonly maxSteps?: number }
  | { readonly type: 'stepper'; readonly directions: DirectionsSpec }
  | { readonly type: 'leaper'; readonly pattern: 'knight' }
  | { readonly type: 'leaper'; readonly offsets: readonly OffsetSpec[] }
  | {
      readonly type: 'pawn';
      readonly promotesTo: readonly string[];
      readonly doubleStepRanks?: readonly number[];
    };

export type EventKindSpec =
  | 'action:accepted'
  | 'ability:used'
  | 'piece:moved'
  | 'piece:captured'
  | 'piece:added'
  | 'piece:removed'
  | 'status:added'
  | 'turn:ended';

export type EventSquareSpec =
  'source' | 'event-piece' | 'event-capturer' | 'event-from' | 'event-to' | 'event-at';

export type ConditionSpec =
  | { readonly type: 'all'; readonly conditions: readonly ConditionSpec[] }
  | { readonly type: 'any'; readonly conditions: readonly ConditionSpec[] }
  | { readonly type: 'not'; readonly condition: ConditionSpec }
  | { readonly type: 'source-has-status'; readonly status: string }
  | { readonly type: 'has-resource'; readonly resource: string; readonly atLeast?: number }
  | { readonly type: 'turn'; readonly is: 'own' | 'enemy' }
  | {
      readonly type: 'event-piece';
      readonly role: 'subject' | 'capturer';
      readonly owner?: 'own' | 'enemy';
      readonly types?: readonly string[];
      readonly isSource?: boolean;
    };

export interface StatusSpec {
  readonly id: string;
  readonly duration?: number;
  readonly data?: Readonly<Record<string, unknown>>;
}

export type EffectSpec =
  | { readonly type: 'teleport-source-to-target' }
  | { readonly type: 'remove-source' }
  | { readonly type: 'remove-target-piece' }
  | { readonly type: 'update-source-state'; readonly patch: Readonly<Record<string, unknown>> }
  | {
      readonly type: 'update-target-piece-state';
      readonly patch: Readonly<Record<string, unknown>>;
    }
  | { readonly type: 'add-source-status'; readonly status: StatusSpec }
  | { readonly type: 'add-target-status'; readonly status: StatusSpec }
  | { readonly type: 'remove-source-status'; readonly status: string }
  | { readonly type: 'remove-target-status'; readonly status: string }
  | {
      readonly type: 'set-source-ability-cooldown';
      readonly ability: string;
      readonly duration: number;
    }
  | {
      readonly type: 'open-reaction';
      readonly actionKinds?: readonly string[];
      readonly reason: string;
    }
  | { readonly type: 'change-resource'; readonly resource: string; readonly amount: number };

export interface TargetSpec {
  readonly required?: boolean;
  readonly range?: number;
  readonly distance?: 'chebyshev' | 'manhattan';
  readonly includeSelf?: boolean;
  readonly occupancy?: 'any' | 'empty' | 'occupied' | 'enemy' | 'friendly';
}

interface AbilitySpecBase {
  readonly id: string;
  readonly displayName: string;
}

export interface ActiveAbilitySpec extends AbilitySpecBase {
  readonly kind: 'active';
  readonly cost?: Readonly<Record<string, number>>;
  readonly consumesTurn?: boolean;
  readonly allowsSelfCheck?: boolean;
  readonly target?: TargetSpec;
  readonly when?: readonly ConditionSpec[];
  readonly effects: readonly EffectSpec[];
}

export interface TriggeredAbilitySpec extends AbilitySpecBase {
  readonly kind: 'triggered';
  readonly on: EventKindSpec;
  readonly targetFrom?: EventSquareSpec;
  readonly priority?: number;
  readonly allowsSelfCheck?: boolean;
  readonly target?: TargetSpec;
  readonly when?: readonly ConditionSpec[];
  readonly effects: readonly EffectSpec[];
}

export interface PassiveAbilitySpec extends AbilitySpecBase {
  readonly kind: 'passive';
  readonly preventsCapture: {
    readonly of: 'self' | 'allies';
    readonly within?: number;
    readonly by?: readonly string[];
  };
}

export type AbilitySpec = ActiveAbilitySpec | TriggeredAbilitySpec | PassiveAbilitySpec;

export interface PieceTypeSpec {
  readonly id: string;
  readonly displayName: string;
  readonly royal?: boolean;
  readonly tags?: readonly string[];
  readonly canMove?: boolean;
  readonly canCapture?: boolean;
  readonly movements?: readonly MovementSpec[];
  readonly abilities?: readonly AbilitySpec[];
}

export interface SetupPieceSpec {
  readonly id?: string;
  readonly type: string;
  readonly owner: string;
  readonly at: string;
}

export interface SetupSpec {
  readonly pieces: readonly SetupPieceSpec[];
  readonly activePlayer?: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface TurnSpec {
  /** Resources each player receives at the start of a turn. */
  readonly resources?: Readonly<Record<string, number>>;
  readonly allowPass?: boolean;
  /** What an action kind costs: `move` or `pass`. */
  readonly actionCosts?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** The turn ends when this resource reaches 0. Default: one action per turn. */
  readonly endsWhenEmpty?: string;
}

export type ObjectiveSpec =
  | {
      readonly type:
        | 'checkmate'
        | 'stalemate'
        | 'royal-captured'
        | 'eliminated'
        | 'fifty-move-rule'
        | 'threefold-repetition';
    }
  | { readonly type: 'reach-square'; readonly squares: readonly string[] };

export interface BoardSpecJson {
  readonly files: number;
  readonly ranks: number;
  readonly blocked?: readonly string[];
}

export interface ModeDefinition {
  readonly schemaVersion: number;
  readonly id: string;
  /** Content version as `MAJOR.MINOR.PATCH`. A published version never changes. */
  readonly version: string;
  readonly displayName: string;
  readonly board: BoardSpecJson;
  readonly players?: readonly [string, string];
  readonly pieceTypes: readonly PieceTypeSpec[];
  readonly setup: SetupSpec;
  readonly turn?: TurnSpec;
  readonly objectives: readonly ObjectiveSpec[];
  readonly chainDepthLimit?: number;
}

export interface ModeIssue {
  /** Where the problem is, for example `pieceTypes[2].abilities[0].effects[1].type`. */
  readonly path: string;
  readonly message: string;
}

export type ModeDefinitionResult =
  | { readonly valid: true; readonly definition: ModeDefinition }
  | { readonly valid: false; readonly issues: readonly ModeIssue[] };
