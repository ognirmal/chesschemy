import { modeLimits } from './limits.js';
import type {
  AbilitySpec,
  ConditionSpec,
  EffectSpec,
  EventKindSpec,
  EventSquareSpec,
  StatusSpec,
  TargetSpec,
} from './mode-definition.js';
import {
  IssueList,
  field,
  item,
  readArray,
  readBoolean,
  readChoice,
  readCounts,
  readData,
  readInteger,
  readName,
  readRecord,
  readText,
  readTyped,
} from './validate-primitives.js';
import type { Json } from './validate-primitives.js';

export interface AbilityScope {
  /** Every piece type id of the mode. */
  readonly typeIds: readonly string[];
  /** The resources the mode declares. */
  readonly resources: readonly string[];
  /** The ids of the abilities of the piece type being read. */
  readonly abilityIds: readonly string[];
}

export const eventKinds = [
  'action:accepted',
  'ability:used',
  'piece:moved',
  'piece:captured',
  'piece:added',
  'piece:removed',
  'status:added',
  'turn:ended',
] as const satisfies readonly EventKindSpec[];

export const eventSquares = [
  'source',
  'event-piece',
  'event-capturer',
  'event-from',
  'event-to',
  'event-at',
] as const satisfies readonly EventSquareSpec[];

const subjectKinds: readonly EventKindSpec[] = [
  'piece:moved',
  'piece:captured',
  'piece:added',
  'piece:removed',
  'status:added',
];

const squareKinds: Readonly<Record<EventSquareSpec, readonly EventKindSpec[] | undefined>> = {
  source: undefined,
  'event-piece': subjectKinds,
  'event-capturer': ['piece:captured'],
  'event-from': ['piece:moved'],
  'event-to': ['piece:moved'],
  'event-at': ['piece:captured'],
};

const effectShapes = {
  'teleport-source-to-target': {},
  'remove-source': {},
  'remove-target-piece': {},
  'update-source-state': { required: ['patch'] },
  'update-target-piece-state': { required: ['patch'] },
  'add-source-status': { required: ['status'] },
  'add-target-status': { required: ['status'] },
  'remove-source-status': { required: ['status'] },
  'remove-target-status': { required: ['status'] },
  'set-source-ability-cooldown': { required: ['ability', 'duration'] },
  'open-reaction': { required: ['reason'], optional: ['actionKinds'] },
  'change-resource': { required: ['resource', 'amount'] },
} as const;

export const effectTypes: readonly string[] = Object.keys(effectShapes);

const targetEffects: ReadonlySet<string> = new Set([
  'teleport-source-to-target',
  'remove-target-piece',
  'update-target-piece-state',
  'add-target-status',
  'remove-target-status',
]);

const conditionShapes = {
  all: { required: ['conditions'] },
  any: { required: ['conditions'] },
  not: { required: ['condition'] },
  'source-has-status': { required: ['status'] },
  'has-resource': { required: ['resource'], optional: ['atLeast'] },
  turn: { required: ['is'] },
  'event-piece': { required: ['role'], optional: ['owner', 'types', 'isSource'] },
} as const;

export const conditionTypes: readonly string[] = Object.keys(conditionShapes);

const actionKinds = ['move', 'ability', 'pass'] as const;

/** Reads one ability. Returns undefined when it has problems. */
export function readAbility(
  list: IssueList,
  value: unknown,
  path: string,
  scope: AbilityScope,
): AbilitySpec | undefined {
  const before = list.issues.length;
  const shared = ['id', 'kind', 'displayName'];
  const kind = readChoice(list, (value as Json | null)?.kind, field(path, 'kind'), [
    'active',
    'triggered',
    'passive',
  ]);

  if (kind === undefined) {
    return undefined;
  }

  const record =
    kind === 'active'
      ? readRecord(
          list,
          value,
          path,
          [...shared, 'effects'],
          ['cost', 'consumesTurn', 'allowsSelfCheck', 'target', 'when'],
        )
      : kind === 'triggered'
        ? readRecord(
            list,
            value,
            path,
            [...shared, 'on', 'effects'],
            ['targetFrom', 'priority', 'allowsSelfCheck', 'target', 'when'],
          )
        : readRecord(list, value, path, [...shared, 'preventsCapture']);

  if (record === undefined) {
    return undefined;
  }

  readName(list, record.id, field(path, 'id'), 'id');
  readText(list, record.displayName, field(path, 'displayName'));

  if (kind === 'passive') {
    readPrevention(list, record.preventsCapture, field(path, 'preventsCapture'), scope);
    return list.issues.length === before ? (record as unknown as AbilitySpec) : undefined;
  }

  readOptionalBoolean(list, record, path, 'allowsSelfCheck');
  const target = readOptionalTarget(list, record, path);

  let on: EventKindSpec | undefined;
  let targetFrom: EventSquareSpec | undefined;

  if (kind === 'active') {
    readOptionalBoolean(list, record, path, 'consumesTurn');
    if (record.cost !== undefined) {
      readCounts(list, record.cost, field(path, 'cost'), 1, scope.resources);
    }
  } else {
    on = readChoice(list, record.on, field(path, 'on'), eventKinds);
    if (record.priority !== undefined) {
      readInteger(list, record.priority, field(path, 'priority'), -100, 100);
    }

    if (record.targetFrom !== undefined) {
      targetFrom = readChoice(list, record.targetFrom, field(path, 'targetFrom'), eventSquares);
      const allowed = targetFrom === undefined ? undefined : squareKinds[targetFrom];
      if (on !== undefined && allowed !== undefined && !allowed.includes(on)) {
        list.add(field(path, 'targetFrom'), `Event ${on} has no such square.`);
      }
    } else if (target !== undefined) {
      list.add(field(path, 'target'), 'A triggered ability with a target needs targetFrom.');
    }
  }

  if (record.when !== undefined) {
    const conditions = readArray(
      list,
      record.when,
      field(path, 'when'),
      0,
      modeLimits.maxConditions,
    );
    conditions?.forEach((entry, index) => {
      readCondition(list, entry, item(field(path, 'when'), index), scope, 1, on);
    });
  }

  const hasTarget =
    kind === 'active'
      ? target !== undefined && target.required !== false
      : targetFrom !== undefined;
  const effects = readArray(list, record.effects, field(path, 'effects'), 0, modeLimits.maxEffects);
  effects?.forEach((entry, index) => {
    readEffect(list, entry, item(field(path, 'effects'), index), scope, hasTarget);
  });

  return list.issues.length === before ? (record as unknown as AbilitySpec) : undefined;
}

function readPrevention(list: IssueList, value: unknown, path: string, scope: AbilityScope): void {
  const record = readRecord(list, value, path, ['of'], ['within', 'by']);
  if (record === undefined) {
    return;
  }

  const of = readChoice(list, record.of, field(path, 'of'), ['self', 'allies']);
  if (record.within !== undefined) {
    readInteger(list, record.within, field(path, 'within'), 0, modeLimits.maxBoardSize);
    if (of === 'self') {
      list.add(field(path, 'within'), 'Only applies when protecting allies.');
    }
  }

  if (record.by !== undefined) {
    readTypeIds(list, record.by, field(path, 'by'), scope);
  }
}

function readOptionalBoolean(list: IssueList, record: Json, path: string, key: string): void {
  if (record[key] !== undefined) {
    readBoolean(list, record[key], field(path, key));
  }
}

function readOptionalTarget(list: IssueList, record: Json, path: string): TargetSpec | undefined {
  if (record.target === undefined) {
    return undefined;
  }

  const targetPath = field(path, 'target');
  const target = readRecord(
    list,
    record.target,
    targetPath,
    [],
    ['required', 'range', 'distance', 'includeSelf', 'occupancy'],
  );
  if (target === undefined) {
    return undefined;
  }

  readOptionalBoolean(list, target, targetPath, 'required');
  readOptionalBoolean(list, target, targetPath, 'includeSelf');
  if (target.range !== undefined) {
    readInteger(list, target.range, field(targetPath, 'range'), 0, modeLimits.maxBoardSize);
  }

  if (target.distance !== undefined) {
    readChoice(list, target.distance, field(targetPath, 'distance'), ['chebyshev', 'manhattan']);
  }

  if (target.occupancy !== undefined) {
    readChoice(list, target.occupancy, field(targetPath, 'occupancy'), [
      'any',
      'empty',
      'occupied',
      'enemy',
      'friendly',
    ]);
  }

  return target;
}

function readTypeIds(
  list: IssueList,
  value: unknown,
  path: string,
  scope: AbilityScope,
): readonly string[] | undefined {
  const entries = readArray(list, value, path, 1, modeLimits.maxPieceTypes);
  entries?.forEach((entry, index) => {
    const id = readName(list, entry, item(path, index), 'id');
    if (id !== undefined && !scope.typeIds.includes(id)) {
      list.add(item(path, index), `Unknown piece type: ${id}.`);
    }
  });

  return entries as readonly string[] | undefined;
}

function readCondition(
  list: IssueList,
  value: unknown,
  path: string,
  scope: AbilityScope,
  depth: number,
  on: EventKindSpec | undefined,
): ConditionSpec | undefined {
  if (depth > modeLimits.maxConditionDepth) {
    list.add(path, `Conditions nest at most ${String(modeLimits.maxConditionDepth)} levels deep.`);
    return undefined;
  }

  const read = readTyped(list, value, path, conditionShapes);
  if (read === undefined) {
    return undefined;
  }

  const { type, record } = read;

  switch (type) {
    case 'all':
    case 'any': {
      const entries = readArray(
        list,
        record.conditions,
        field(path, 'conditions'),
        1,
        modeLimits.maxConditions,
      );
      entries?.forEach((entry, index) => {
        readCondition(list, entry, item(field(path, 'conditions'), index), scope, depth + 1, on);
      });
      break;
    }
    case 'not':
      readCondition(list, record.condition, field(path, 'condition'), scope, depth + 1, on);
      break;
    case 'source-has-status':
      readName(list, record.status, field(path, 'status'), 'name');
      break;
    case 'has-resource': {
      const resource = readName(list, record.resource, field(path, 'resource'), 'name');
      if (resource !== undefined && !scope.resources.includes(resource)) {
        list.add(field(path, 'resource'), 'Resource is not declared in turn.resources.');
      }

      if (record.atLeast !== undefined) {
        readInteger(list, record.atLeast, field(path, 'atLeast'), 1, modeLimits.maxResourceValue);
      }

      break;
    }
    case 'turn':
      readChoice(list, record.is, field(path, 'is'), ['own', 'enemy']);
      break;
    default:
      readEventPieceCondition(list, record, path, scope, on);
  }

  return record as unknown as ConditionSpec;
}

function readEventPieceCondition(
  list: IssueList,
  record: Json,
  path: string,
  scope: AbilityScope,
  on: EventKindSpec | undefined,
): void {
  const role = readChoice(list, record.role, field(path, 'role'), ['subject', 'capturer']);

  if (on === undefined) {
    list.add(path, 'Only triggered abilities can look at the piece of an event.');
  } else if (role !== undefined) {
    const carries = role === 'subject' ? subjectKinds : ['piece:captured'];
    if (!carries.includes(on)) {
      list.add(field(path, 'role'), `Event ${on} has no ${role} piece.`);
    }
  }

  if (record.owner !== undefined) {
    readChoice(list, record.owner, field(path, 'owner'), ['own', 'enemy']);
  }

  if (record.types !== undefined) {
    readTypeIds(list, record.types, field(path, 'types'), scope);
  }

  readOptionalBoolean(list, record, path, 'isSource');
}

function readStatus(list: IssueList, value: unknown, path: string): StatusSpec | undefined {
  const record = readRecord(list, value, path, ['id'], ['duration', 'data']);
  if (record === undefined) {
    return undefined;
  }

  readName(list, record.id, field(path, 'id'), 'name');
  if (record.duration !== undefined) {
    readInteger(list, record.duration, field(path, 'duration'), 1, modeLimits.maxResourceValue);
  }

  if (record.data !== undefined) {
    readData(list, record.data, field(path, 'data'));
  }

  return record as unknown as StatusSpec;
}

function readEffect(
  list: IssueList,
  value: unknown,
  path: string,
  scope: AbilityScope,
  hasTarget: boolean,
): EffectSpec | undefined {
  const read = readTyped(list, value, path, effectShapes);
  if (read === undefined) {
    return undefined;
  }

  const { type, record } = read;

  if (targetEffects.has(type) && !hasTarget) {
    list.add(
      field(path, 'type'),
      'Needs a target: give the ability a required target, or targetFrom if it is triggered.',
    );
  }

  switch (type) {
    case 'update-source-state':
    case 'update-target-piece-state':
      readData(list, record.patch, field(path, 'patch'), ['statuses']);
      break;
    case 'add-source-status':
    case 'add-target-status':
      readStatus(list, record.status, field(path, 'status'));
      break;
    case 'remove-source-status':
    case 'remove-target-status':
      readName(list, record.status, field(path, 'status'), 'name');
      break;
    case 'set-source-ability-cooldown': {
      const ability = readName(list, record.ability, field(path, 'ability'), 'id');
      if (ability !== undefined && !scope.abilityIds.includes(ability)) {
        list.add(field(path, 'ability'), `This piece type has no ability ${ability}.`);
      }

      readInteger(list, record.duration, field(path, 'duration'), 1, modeLimits.maxResourceValue);
      break;
    }
    case 'open-reaction': {
      readText(list, record.reason, field(path, 'reason'));
      if (record.actionKinds !== undefined) {
        const kinds = readArray(list, record.actionKinds, field(path, 'actionKinds'), 1, 3);
        kinds?.forEach((kind, index) => {
          readChoice(list, kind, item(field(path, 'actionKinds'), index), actionKinds);
        });
      }

      break;
    }
    case 'change-resource': {
      const resource = readName(list, record.resource, field(path, 'resource'), 'name');
      if (resource !== undefined && !scope.resources.includes(resource)) {
        list.add(field(path, 'resource'), 'Resource is not declared in turn.resources.');
      }

      readInteger(
        list,
        record.amount,
        field(path, 'amount'),
        -modeLimits.maxResourceValue,
        modeLimits.maxResourceValue,
      );
      if (record.amount === 0) {
        list.add(field(path, 'amount'), 'Must not be 0.');
      }

      break;
    }
    default:
      break;
  }

  return record as unknown as EffectSpec;
}
