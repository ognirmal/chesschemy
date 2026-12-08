import { createStatus } from '../statuses/status-effect.js';
import { checkTarget } from '../abilities/target-rules.js';
import {
  allOf,
  anyOf,
  hasResource,
  hasSourceStatus,
  isTurnOf,
  matchesEventPiece,
  negate,
} from '../abilities/conditions.js';
import type { Condition } from '../abilities/conditions.js';
import {
  createActiveAbility,
  createCapturePrevention,
  createTriggeredAbility,
} from '../abilities/ability-builders.js';
import type { AbilityDefinition } from '../abilities/ability-definition.js';
import { ValidationError } from '../core/errors.js';
import { defineMode } from '../core/mode.js';
import type { GameMode, Objective, TurnPolicy } from '../core/mode.js';
import { parseSquare } from '../core/squares.js';
import type { Piece } from '../core/types.js';
import {
  addSourceStatus,
  addTargetStatus,
  changeResource,
  openReaction,
  removeSource,
  removeSourceStatus,
  removeTargetPiece,
  removeTargetStatus,
  setSourceAbilityCooldown,
  teleportSourceToTarget,
  updateSourceState,
  updateTargetPieceState,
} from '../effects/effect-definition.js';
import type { EffectDefinition } from '../effects/effect-definition.js';
import { getEventSquare } from '../events/event-targets.js';
import { leaper, slider, stepper } from '../movement/movement-primitives.js';
import type { MovementPattern } from '../movement/movement-pattern.js';
import { createPawnType } from '../pieces/standard-piece-types.js';
import { definePiece } from '../pieces/piece-type.js';
import type { PieceType } from '../pieces/piece-type.js';
import {
  checkmate,
  eliminated,
  fiftyMoveRule,
  reachSquare,
  royalCaptured,
  stalemate,
  threefoldRepetition,
} from '../rules/objectives.js';
import type {
  AbilitySpec,
  ConditionSpec,
  EffectSpec,
  ModeDefinition,
  MovementSpec,
  ObjectiveSpec,
  PieceTypeSpec,
  StatusSpec,
} from './mode-definition.js';
import { hashDefinition } from './fingerprint.js';
import { formatModeIssues, validateModeDefinition } from './validate-mode-definition.js';

/**
 * Builds a game mode from a JSON definition. The definition is validated again, so
 * a hand-built object is as safe as parsed text. The mode only holds closures over
 * the validated values: no player code ever runs.
 */
export function createModeFromDefinition(definition: ModeDefinition): GameMode {
  const result = validateModeDefinition(definition);
  if (!result.valid) {
    throw new ValidationError(formatModeIssues(result.issues));
  }

  const spec = result.definition;
  const players = spec.players ?? (['white', 'black'] as const);

  return defineMode({
    id: spec.id,
    version: spec.version,
    fingerprint: hashDefinition(spec),
    displayName: spec.displayName,
    board: {
      files: spec.board.files,
      ranks: spec.board.ranks,
      ...(spec.board.blocked === undefined
        ? {}
        : { blocked: spec.board.blocked.map((square) => parseSquare(square)) }),
    },
    players,
    pieceTypes: spec.pieceTypes.map(createPieceType),
    objectives: spec.objectives.map(createObjective),
    ...(spec.turn === undefined ? {} : { turn: createTurnPolicy(spec.turn) }),
    ...(spec.chainDepthLimit === undefined ? {} : { chainDepthLimit: spec.chainDepthLimit }),
    setup: () => ({
      pieces: createSetupPieces(spec),
      activePlayer: spec.setup.activePlayer ?? players[0],
      ...(spec.setup.data === undefined ? {} : { data: structuredClone(spec.setup.data) }),
    }),
  });
}

function createSetupPieces(spec: ModeDefinition): readonly Piece[] {
  const counts = new Map<string, number>();

  return spec.setup.pieces.map((entry) => {
    const key = `${entry.owner}-${entry.type}`;
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);

    return {
      id: entry.id ?? `${key}-${String(next)}`,
      typeId: entry.type,
      owner: entry.owner,
      position: parseSquare(entry.at),
    };
  });
}

function createPieceType(spec: PieceTypeSpec): PieceType {
  const pawn = spec.movements?.find((movement) => movement.type === 'pawn');
  const base =
    pawn?.type === 'pawn'
      ? createPawnType({
          promotionTypeIds: pawn.promotesTo,
          ...(pawn.doubleStepRanks === undefined ? {} : { doubleStepRanks: pawn.doubleStepRanks }),
        })
      : { movements: (spec.movements ?? []).flatMap(createMovement) };

  return definePiece({
    ...base,
    id: spec.id,
    displayName: spec.displayName,
    ...(spec.royal === undefined ? {} : { royal: spec.royal }),
    ...(spec.tags === undefined ? {} : { tags: spec.tags }),
    ...(spec.canMove === undefined ? {} : { canMove: spec.canMove }),
    ...(spec.canCapture === undefined ? {} : { canCapture: spec.canCapture }),
    abilities: (spec.abilities ?? []).map(createAbility),
  });
}

function createMovement(spec: MovementSpec): readonly MovementPattern[] {
  switch (spec.type) {
    case 'slider':
      return [
        slider({
          directions: spec.directions,
          ...(spec.maxSteps === undefined ? {} : { maxSteps: spec.maxSteps }),
        }),
      ];
    case 'stepper':
      return [stepper({ directions: spec.directions })];
    case 'leaper':
      return [leaper('pattern' in spec ? { pattern: spec.pattern } : { offsets: spec.offsets })];
    case 'pawn':
      return [];
  }
}

function createAbility(spec: AbilitySpec): AbilityDefinition {
  if (spec.kind === 'passive') {
    return createCapturePrevention({
      id: spec.id,
      displayName: spec.displayName,
      of: spec.preventsCapture.of,
      ...(spec.preventsCapture.within === undefined ? {} : { within: spec.preventsCapture.within }),
      ...(spec.preventsCapture.by === undefined ? {} : { by: spec.preventsCapture.by }),
    });
  }

  const effects = spec.effects.map(createEffect);
  const conditions = (spec.when ?? []).map(createCondition);
  const shared = {
    id: spec.id,
    displayName: spec.displayName,
    effects,
    ...(spec.allowsSelfCheck === undefined ? {} : { allowsSelfCheck: spec.allowsSelfCheck }),
    ...(spec.target === undefined ? {} : { target: spec.target }),
  };

  if (spec.kind === 'active') {
    return createActiveAbility({
      ...shared,
      ...(spec.cost === undefined ? {} : { cost: spec.cost }),
      ...(spec.consumesTurn === undefined ? {} : { consumesTurn: spec.consumesTurn }),
      ...(conditions.length === 0 ? {} : { when: allOf(...conditions) }),
    });
  }

  const { targetFrom } = spec;
  const created: { ability?: AbilityDefinition } = {};

  // A trigger whose target does not fit its rules stays quiet instead of failing the action.
  const hasValidTarget: Condition = (context) =>
    targetFrom === undefined ||
    created.ability === undefined ||
    checkTarget(
      context.state,
      context.source,
      created.ability,
      getEventSquare(context, targetFrom),
      'Triggered ability',
    ) === undefined;

  const ability = createTriggeredAbility({
    ...shared,
    on: spec.on,
    when: allOf(...conditions, hasValidTarget),
    ...(targetFrom === undefined ? {} : { targetFrom }),
    ...(spec.priority === undefined ? {} : { priority: spec.priority }),
  });

  created.ability = ability;
  return ability;
}

function createCondition(spec: ConditionSpec): Condition {
  switch (spec.type) {
    case 'all':
      return allOf(...spec.conditions.map(createCondition));
    case 'any':
      return anyOf(...spec.conditions.map(createCondition));
    case 'not':
      return negate(createCondition(spec.condition));
    case 'source-has-status':
      return hasSourceStatus(spec.status);
    case 'has-resource':
      return hasResource(spec.resource, spec.atLeast);
    case 'turn':
      return isTurnOf(spec.is);
    case 'event-piece':
      return matchesEventPiece({
        role: spec.role,
        ...(spec.owner === undefined ? {} : { owner: spec.owner }),
        ...(spec.types === undefined ? {} : { types: spec.types }),
        ...(spec.isSource === undefined ? {} : { isSource: spec.isSource }),
      });
  }
}

function createStatusFromSpec(spec: StatusSpec): ReturnType<typeof createStatus> {
  return createStatus(spec.id, {
    ...(spec.duration === undefined ? {} : { duration: spec.duration }),
    ...(spec.data === undefined ? {} : { data: spec.data }),
  });
}

function createEffect(spec: EffectSpec): EffectDefinition {
  switch (spec.type) {
    case 'teleport-source-to-target':
      return teleportSourceToTarget();
    case 'remove-source':
      return removeSource();
    case 'remove-target-piece':
      return removeTargetPiece();
    case 'update-source-state':
      return updateSourceState(spec.patch);
    case 'update-target-piece-state':
      return updateTargetPieceState(spec.patch);
    case 'add-source-status':
      return addSourceStatus(createStatusFromSpec(spec.status));
    case 'add-target-status':
      return addTargetStatus(createStatusFromSpec(spec.status));
    case 'remove-source-status':
      return removeSourceStatus(spec.status);
    case 'remove-target-status':
      return removeTargetStatus(spec.status);
    case 'set-source-ability-cooldown':
      return setSourceAbilityCooldown(spec.ability, spec.duration);
    case 'open-reaction':
      return openReaction({
        reason: spec.reason,
        ...(spec.actionKinds === undefined ? {} : { actionKinds: spec.actionKinds }),
      });
    case 'change-resource':
      return changeResource(spec.resource, spec.amount);
  }
}

function createObjective(spec: ObjectiveSpec): Objective {
  switch (spec.type) {
    case 'checkmate':
      return checkmate;
    case 'stalemate':
      return stalemate;
    case 'royal-captured':
      return royalCaptured;
    case 'eliminated':
      return eliminated;
    case 'fifty-move-rule':
      return fiftyMoveRule;
    case 'threefold-repetition':
      return threefoldRepetition;
    case 'reach-square':
      return reachSquare(spec.squares.map((square) => parseSquare(square)));
  }
}

function createTurnPolicy(spec: NonNullable<ModeDefinition['turn']>): TurnPolicy {
  const costs = new Map(Object.entries(spec.actionCosts ?? {}));
  const { endsWhenEmpty } = spec;

  return {
    ...(spec.resources === undefined ? {} : { resources: spec.resources }),
    ...(spec.allowPass === undefined ? {} : { allowPass: spec.allowPass }),
    ...(costs.size === 0 ? {} : { getCost: (_state, action) => costs.get(action.kind) }),
    ...(endsWhenEmpty === undefined
      ? {}
      : {
          afterAction: (state): 'continue' | 'end' =>
            (state.turn.resources[endsWhenEmpty] ?? 0) === 0 ? 'end' : 'continue',
        }),
  };
}
