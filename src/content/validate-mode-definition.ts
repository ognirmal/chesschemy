import { ValidationError } from '../core/errors.js';
import { CURRENT_SCHEMA_VERSION, modeLimits } from './limits.js';
import { migrateModeDefinition } from './migrate-mode-definition.js';
import type { ModeDefinition, ModeDefinitionResult, ModeIssue } from './mode-definition.js';
import { readAbility } from './validate-abilities.js';
import type { AbilityScope } from './validate-abilities.js';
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
  readSquare,
  readText,
  readTyped,
  readVersion,
} from './validate-primitives.js';
import type { Json } from './validate-primitives.js';

const objectiveShapes = {
  checkmate: {},
  stalemate: {},
  'royal-captured': {},
  eliminated: {},
  'fifty-move-rule': {},
  'threefold-repetition': {},
  'reach-square': { required: ['squares'] },
} as const;

const movementShapes = {
  slider: { required: ['directions'], optional: ['maxSteps'] },
  stepper: { required: ['directions'] },
  leaper: { optional: ['pattern', 'offsets'] },
  pawn: { required: ['promotesTo'], optional: ['doubleStepRanks'] },
} as const;

export const movementTypes: readonly string[] = Object.keys(movementShapes);
export const objectiveTypes: readonly string[] = Object.keys(objectiveShapes);

const directionSets = ['orthogonal', 'diagonal', 'all'] as const;

/**
 * Checks untrusted input against the mode definition format. Never throws:
 * it reports every problem it finds, each with the path where it was found.
 * A definition in an older format is migrated first, so a valid result always
 * has the current format.
 */
export function validateModeDefinition(input: unknown): ModeDefinitionResult {
  const list = new IssueList();
  const data = migrate(list, toPlainJson(list, input));

  if (data !== undefined) {
    readDefinition(list, data);
  }

  return list.issues.length > 0 || data === undefined
    ? { valid: false, issues: list.issues }
    : { valid: true, definition: data as unknown as ModeDefinition };
}

/** Parses JSON text and validates it. Throws a ValidationError that lists every issue. */
export function parseModeDefinition(text: string): ModeDefinition {
  if (new TextEncoder().encode(text).length > modeLimits.maxTextBytes) {
    throw new ValidationError(
      `Mode definition is larger than ${String(modeLimits.maxTextBytes)} bytes.`,
    );
  }

  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    throw new ValidationError('Mode definition is not valid JSON.');
  }

  const result = validateModeDefinition(input);
  if (!result.valid) {
    throw new ValidationError(formatModeIssues(result.issues));
  }

  return result.definition;
}

function migrate(list: IssueList, data: unknown): unknown {
  if (data === undefined) {
    return undefined;
  }

  try {
    return migrateModeDefinition(data);
  } catch (error) {
    list.add('schemaVersion', error instanceof Error ? error.message : 'Cannot migrate.');
    return undefined;
  }
}

/** One line per issue, for error messages and logs. */
export function formatModeIssues(issues: readonly ModeIssue[]): string {
  return `Invalid mode definition:\n${issues.map((issue) => `- ${issue.path}: ${issue.message}`).join('\n')}`;
}

/** A copy that is pure JSON, so nothing can change after it was checked. */
function toPlainJson(list: IssueList, input: unknown): unknown {
  try {
    const text = JSON.stringify(input);
    if (text === undefined) {
      list.add('', 'Must be JSON data.');
      return undefined;
    }

    return JSON.parse(text) as unknown;
  } catch {
    list.add('', 'Must be JSON data without cycles or unsupported values.');
    return undefined;
  }
}

function readDefinition(list: IssueList, data: unknown): void {
  const root = readRecord(
    list,
    data,
    '',
    ['schemaVersion', 'id', 'version', 'displayName', 'board', 'pieceTypes', 'setup', 'objectives'],
    ['players', 'turn', 'chainDepthLimit'],
  );
  if (root === undefined) {
    return;
  }

  if (root.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    list.add('schemaVersion', `Must be ${String(CURRENT_SCHEMA_VERSION)}.`);
  }

  readName(list, root.id, 'id', 'id');
  readVersion(list, root.version, 'version');
  readText(list, root.displayName, 'displayName');

  const board = readBoard(list, root.board);
  const players = readPlayers(list, root.players);
  const resources = readTurn(list, root.turn);

  if (root.chainDepthLimit !== undefined) {
    readInteger(list, root.chainDepthLimit, 'chainDepthLimit', 1, modeLimits.maxChainDepthLimit);
  }

  const typeIds = readTypeIds(list, root.pieceTypes);
  const scope = { typeIds, resources };
  readPieceTypes(list, root.pieceTypes, scope);

  if (board !== undefined) {
    readSetup(list, root.setup, board, players, typeIds);
    readObjectives(list, root.objectives, board);
  }
}

interface BoardInfo {
  readonly files: number;
  readonly ranks: number;
  readonly blocked: ReadonlySet<string>;
}

function readBoard(list: IssueList, value: unknown): BoardInfo | undefined {
  const record = readRecord(list, value, 'board', ['files', 'ranks'], ['blocked']);
  if (record === undefined) {
    return undefined;
  }

  const files = readInteger(list, record.files, 'board.files', 1, modeLimits.maxBoardSize);
  const ranks = readInteger(list, record.ranks, 'board.ranks', 1, modeLimits.maxBoardSize);
  if (files === undefined || ranks === undefined) {
    return undefined;
  }

  if (files * ranks > modeLimits.maxSquares) {
    list.add('board', `Has more than ${String(modeLimits.maxSquares)} squares.`);
    return undefined;
  }

  const blocked = new Set<string>();
  if (record.blocked !== undefined) {
    const squares = readArray(
      list,
      record.blocked,
      'board.blocked',
      0,
      modeLimits.maxBlockedSquares,
    );
    squares?.forEach((entry, index) => {
      const square = readSquare(list, entry, item('board.blocked', index), { files, ranks });
      if (square === undefined) {
        return;
      }

      if (blocked.has(String(entry))) {
        list.add(item('board.blocked', index), 'Square is listed twice.');
      }

      blocked.add(String(entry));
    });
  }

  return { files, ranks, blocked };
}

function readPlayers(list: IssueList, value: unknown): readonly [string, string] {
  if (value === undefined) {
    return ['white', 'black'];
  }

  const entries = readArray(list, value, 'players', 2, 2);
  const names = (entries ?? []).map((entry, index) =>
    readName(list, entry, item('players', index), 'owner'),
  );
  const [first, second] = names;

  if (first !== undefined && first === second) {
    list.add('players', 'The two players must have different names.');
  }

  return [first ?? 'white', second ?? 'black'];
}

/** Reads `turn` and returns the names of the declared resources. */
function readTurn(list: IssueList, value: unknown): readonly string[] {
  if (value === undefined) {
    return [];
  }

  const record = readRecord(
    list,
    value,
    'turn',
    [],
    ['resources', 'allowPass', 'actionCosts', 'endsWhenEmpty'],
  );
  if (record === undefined) {
    return [];
  }

  const declared =
    record.resources === undefined
      ? {}
      : (readCounts(list, record.resources, 'turn.resources', 0) ?? {});
  const names = Object.keys(declared);

  if (record.allowPass !== undefined) {
    readBoolean(list, record.allowPass, 'turn.allowPass');
  }

  if (record.actionCosts !== undefined) {
    const costs = readRecord(list, record.actionCosts, 'turn.actionCosts', [], ['move', 'pass']);
    for (const kind of ['move', 'pass']) {
      if (costs?.[kind] !== undefined) {
        readCounts(list, costs[kind], field('turn.actionCosts', kind), 1, names);
      }
    }
  }

  if (record.endsWhenEmpty !== undefined) {
    const name = readName(list, record.endsWhenEmpty, 'turn.endsWhenEmpty', 'name');
    if (name !== undefined && !names.includes(name)) {
      list.add('turn.endsWhenEmpty', 'Resource is not declared in turn.resources.');
    }
  }

  return names;
}

function readTypeIds(list: IssueList, value: unknown): readonly string[] {
  const entries = readArray(list, value, 'pieceTypes', 1, modeLimits.maxPieceTypes);
  const ids: string[] = [];

  entries?.forEach((entry, index) => {
    const id = readName(
      list,
      (entry as Json | null)?.id,
      field(item('pieceTypes', index), 'id'),
      'id',
    );
    if (id === undefined) {
      return;
    }

    if (ids.includes(id)) {
      list.add(field(item('pieceTypes', index), 'id'), `Duplicate piece type id: ${id}.`);
    }

    ids.push(id);
  });

  return ids;
}

function readPieceTypes(
  list: IssueList,
  value: unknown,
  scope: Omit<AbilityScope, 'abilityIds'>,
): void {
  if (!Array.isArray(value) || value.length > modeLimits.maxPieceTypes) {
    return;
  }

  value.forEach((entry: unknown, index) => {
    const path = item('pieceTypes', index);
    const record = readRecord(
      list,
      entry,
      path,
      ['id', 'displayName'],
      ['royal', 'tags', 'canMove', 'canCapture', 'movements', 'abilities'],
    );
    if (record === undefined) {
      return;
    }

    readText(list, record.displayName, field(path, 'displayName'));
    for (const key of ['royal', 'canMove', 'canCapture']) {
      if (record[key] !== undefined) {
        readBoolean(list, record[key], field(path, key));
      }
    }

    if (record.tags !== undefined) {
      const tags = readArray(list, record.tags, field(path, 'tags'), 0, modeLimits.maxTags);
      tags?.forEach((tag, tagIndex) => {
        readName(list, tag, item(field(path, 'tags'), tagIndex), 'name');
      });
    }

    readMovements(list, record.movements, field(path, 'movements'), scope);
    readAbilities(list, record.abilities, field(path, 'abilities'), scope);
  });
}

function readMovements(
  list: IssueList,
  value: unknown,
  path: string,
  scope: Omit<AbilityScope, 'abilityIds'>,
): void {
  if (value === undefined) {
    return;
  }

  const entries = readArray(list, value, path, 0, modeLimits.maxMovements);
  entries?.forEach((entry, index) => {
    const entryPath = item(path, index);
    const read = readTyped(list, entry, entryPath, movementShapes);
    if (read === undefined) {
      return;
    }

    const { type, record } = read;

    if (type === 'pawn') {
      if (entries.length > 1) {
        list.add(entryPath, 'A pawn movement cannot be combined with other movements.');
      }

      readPawn(list, record, entryPath, scope);
    } else if (type === 'leaper') {
      readLeaper(list, record, entryPath);
    } else {
      readDirections(list, record.directions, field(entryPath, 'directions'));
      if (type === 'slider' && record.maxSteps !== undefined) {
        readInteger(
          list,
          record.maxSteps,
          field(entryPath, 'maxSteps'),
          1,
          modeLimits.maxBoardSize,
        );
      }
    }
  });
}

function readPawn(
  list: IssueList,
  record: Json,
  path: string,
  scope: Omit<AbilityScope, 'abilityIds'>,
): void {
  const promotions = readArray(
    list,
    record.promotesTo,
    field(path, 'promotesTo'),
    1,
    modeLimits.maxPromotions,
  );
  promotions?.forEach((entry, index) => {
    const id = readName(list, entry, item(field(path, 'promotesTo'), index), 'id');
    if (id !== undefined && !scope.typeIds.includes(id)) {
      list.add(item(field(path, 'promotesTo'), index), `Unknown piece type: ${id}.`);
    }
  });

  if (record.doubleStepRanks !== undefined) {
    const ranks = readArray(list, record.doubleStepRanks, field(path, 'doubleStepRanks'), 0, 8);
    ranks?.forEach((rank, index) => {
      readInteger(
        list,
        rank,
        item(field(path, 'doubleStepRanks'), index),
        1,
        modeLimits.maxBoardSize,
      );
    });
  }
}

function readLeaper(list: IssueList, record: Json, path: string): void {
  const hasPattern = record.pattern !== undefined;
  const hasOffsets = record.offsets !== undefined;

  if (hasPattern === hasOffsets) {
    list.add(path, 'Give either pattern or offsets.');
    return;
  }

  if (hasPattern) {
    readChoice(list, record.pattern, field(path, 'pattern'), ['knight']);
  } else {
    readOffsets(list, record.offsets, field(path, 'offsets'), modeLimits.maxOffsets);
  }
}

function readDirections(list: IssueList, value: unknown, path: string): void {
  if (typeof value === 'string') {
    readChoice(list, value, path, directionSets);
  } else {
    readOffsets(list, value, path, modeLimits.maxDirections);
  }
}

function readOffsets(list: IssueList, value: unknown, path: string, max: number): void {
  const entries = readArray(list, value, path, 1, max);
  entries?.forEach((entry, index) => {
    const entryPath = item(path, index);
    const pair = readArray(list, entry, entryPath, 2, 2);
    const numbers = (pair ?? []).map((number, position) =>
      readInteger(
        list,
        number,
        item(entryPath, position),
        -modeLimits.maxOffset,
        modeLimits.maxOffset,
      ),
    );

    if (numbers.length === 2 && numbers[0] === 0 && numbers[1] === 0) {
      list.add(entryPath, 'An offset cannot be [0, 0].');
    }
  });
}

function readAbilities(
  list: IssueList,
  value: unknown,
  path: string,
  scope: Omit<AbilityScope, 'abilityIds'>,
): void {
  if (value === undefined) {
    return;
  }

  const entries = readArray(list, value, path, 0, modeLimits.maxAbilities);
  const abilityIds = (entries ?? []).flatMap((entry) => {
    const id = (entry as Json | null)?.id;
    return typeof id === 'string' ? [id] : [];
  });
  const seen = new Set<string>();

  entries?.forEach((entry, index) => {
    const entryPath = item(path, index);
    const id = (entry as Json | null)?.id;
    if (typeof id === 'string') {
      if (seen.has(id)) {
        list.add(field(entryPath, 'id'), `Duplicate ability id: ${id}.`);
      }

      seen.add(id);
    }

    readAbility(list, entry, entryPath, { ...scope, abilityIds });
  });
}

function readSetup(
  list: IssueList,
  value: unknown,
  board: BoardInfo,
  players: readonly [string, string],
  typeIds: readonly string[],
): void {
  const record = readRecord(list, value, 'setup', ['pieces'], ['activePlayer', 'data']);
  if (record === undefined) {
    return;
  }

  if (record.activePlayer !== undefined) {
    readChoice(list, record.activePlayer, 'setup.activePlayer', players);
  }

  if (record.data !== undefined) {
    readData(list, record.data, 'setup.data');
  }

  const entries = readArray(list, record.pieces, 'setup.pieces', 0, modeLimits.maxSetupPieces);
  const squares = new Set<string>();
  const ids = new Set<string>();
  const counts = new Map<string, number>();

  entries?.forEach((entry, index) => {
    const path = item('setup.pieces', index);
    const piece = readRecord(list, entry, path, ['type', 'owner', 'at'], ['id']);
    if (piece === undefined) {
      return;
    }

    const type = readName(list, piece.type, field(path, 'type'), 'id');
    if (type !== undefined && !typeIds.includes(type)) {
      list.add(field(path, 'type'), `Unknown piece type: ${type}.`);
    }

    const owner = readChoice(list, piece.owner, field(path, 'owner'), players);
    const square = readSquare(list, piece.at, field(path, 'at'), board);
    if (square !== undefined) {
      const key = String(piece.at);
      if (board.blocked.has(key)) {
        list.add(field(path, 'at'), 'Square is blocked.');
      } else if (squares.has(key)) {
        list.add(field(path, 'at'), 'Another piece already stands on this square.');
      }

      squares.add(key);
    }

    let id: string | undefined;
    if (piece.id !== undefined) {
      id = readName(list, piece.id, field(path, 'id'), 'piece-id');
    } else if (type !== undefined && owner !== undefined) {
      const key = `${owner}-${type}`;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      id = `${key}-${String(next)}`;
    }

    if (id !== undefined) {
      if (ids.has(id)) {
        list.add(path, `Duplicate piece id: ${id}.`);
      }

      ids.add(id);
    }
  });
}

function readObjectives(list: IssueList, value: unknown, board: BoardInfo): void {
  const entries = readArray(list, value, 'objectives', 0, 8);
  const seen = new Set<string>();

  entries?.forEach((entry, index) => {
    const path = item('objectives', index);
    const read = readTyped(list, entry, path, objectiveShapes);
    if (read === undefined) {
      return;
    }

    if (seen.has(read.type)) {
      list.add(field(path, 'type'), `Objective ${read.type} is listed twice.`);
    }

    seen.add(read.type);

    if (read.type === 'reach-square') {
      const squares = readArray(
        list,
        read.record.squares,
        field(path, 'squares'),
        1,
        modeLimits.maxObjectiveSquares,
      );
      squares?.forEach((square, squareIndex) => {
        const squarePath = item(field(path, 'squares'), squareIndex);
        if (
          readSquare(list, square, squarePath, board) !== undefined &&
          board.blocked.has(String(square))
        ) {
          list.add(squarePath, 'Square is blocked.');
        }
      });
    }
  });
}
