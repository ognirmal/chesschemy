import type { ModeIssue } from './mode-definition.js';
import { modeLimits } from './limits.js';

/** Collects every issue found while reading a definition. */
export class IssueList {
  public readonly issues: ModeIssue[] = [];

  public add(path: string, message: string): void {
    this.issues.push({ path: path === '' ? '(root)' : path, message });
  }
}

export type Json = Record<string, unknown>;

const idPattern = /^[a-z][a-z0-9-]*$/u;
const namePattern = /^[a-z][a-z0-9_:-]*$/u;
const ownerPattern = /^[a-z][a-z0-9_-]*$/u;
const squarePattern = /^([a-z])([1-9][0-9]?)$/u;
const versionPattern = /^(0|[1-9][0-9]{0,8})(\.(0|[1-9][0-9]{0,8})){2}$/u;

export type NameKind = 'id' | 'name' | 'owner' | 'piece-id';

export function field(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

export function item(path: string, index: number): string {
  return `${path}[${String(index)}]`;
}

/** A plain object whose keys are all allowed. Reports unknown and missing keys. */
export function readRecord(
  list: IssueList,
  value: unknown,
  path: string,
  required: readonly string[],
  optional: readonly string[] = [],
): Json | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    list.add(path, 'Must be an object.');
    return undefined;
  }

  const record = value as Json;
  const keys = Object.keys(record);

  if (keys.length > modeLimits.maxKeysPerObject) {
    list.add(path, `Has too many keys (at most ${String(modeLimits.maxKeysPerObject)}).`);
    return undefined;
  }

  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      list.add(field(path, key), 'This key is not allowed.');
    } else if (!required.includes(key) && !optional.includes(key)) {
      list.add(field(path, key), 'Unknown key.');
    }
  }

  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      list.add(field(path, key), 'Is required.');
    }
  }

  return record;
}

export function readArray(
  list: IssueList,
  value: unknown,
  path: string,
  min: number,
  max: number,
): readonly unknown[] | undefined {
  if (!Array.isArray(value)) {
    list.add(path, 'Must be an array.');
    return undefined;
  }

  if (value.length < min || value.length > max) {
    list.add(path, `Must have ${String(min)} to ${String(max)} entries.`);
    return undefined;
  }

  return value as readonly unknown[];
}

export function readText(
  list: IssueList,
  value: unknown,
  path: string,
  max: number = modeLimits.maxStringLength,
): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    list.add(path, `Must be a text of 1 to ${String(max)} characters.`);
    return undefined;
  }

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      list.add(path, 'Must not contain control characters.');
      return undefined;
    }
  }

  return value;
}

export function readName(
  list: IssueList,
  value: unknown,
  path: string,
  kind: NameKind,
): string | undefined {
  const pattern = kind === 'id' ? idPattern : kind === 'owner' ? ownerPattern : namePattern;
  const max = kind === 'piece-id' ? 64 : modeLimits.maxIdLength;

  if (
    typeof value !== 'string' ||
    value.length > max ||
    !(kind === 'piece-id' ? ownerPattern : pattern).test(value)
  ) {
    list.add(
      path,
      kind === 'id'
        ? 'Must be lowercase letters, digits and dashes, starting with a letter.'
        : 'Must be lowercase letters, digits, dashes, underscores or colons, starting with a letter.',
    );
    return undefined;
  }

  if (value in Object.prototype) {
    list.add(path, 'This name is reserved.');
    return undefined;
  }

  return value;
}

export function readInteger(
  list: IssueList,
  value: unknown,
  path: string,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    list.add(path, `Must be a whole number from ${String(min)} to ${String(max)}.`);
    return undefined;
  }

  return value;
}

export function readBoolean(list: IssueList, value: unknown, path: string): boolean | undefined {
  if (typeof value !== 'boolean') {
    list.add(path, 'Must be true or false.');
    return undefined;
  }

  return value;
}

export function readChoice<T extends string>(
  list: IssueList,
  value: unknown,
  path: string,
  choices: readonly T[],
): T | undefined {
  const match = choices.find((choice) => choice === value);
  if (match === undefined) {
    list.add(path, `Must be one of: ${choices.join(', ')}.`);
  }

  return match;
}

export function readVersion(list: IssueList, value: unknown, path: string): string | undefined {
  if (typeof value !== 'string' || !versionPattern.test(value)) {
    list.add(path, 'Must be a version like 1.0.0.');
    return undefined;
  }

  return value;
}

export interface Square {
  readonly file: number;
  readonly rank: number;
}

/** Reads a square such as `c4` and checks that it lies on the board. */
export function readSquare(
  list: IssueList,
  value: unknown,
  path: string,
  board: { readonly files: number; readonly ranks: number },
): Square | undefined {
  const match = typeof value === 'string' ? squarePattern.exec(value) : null;
  const letter = match?.[1];
  const rank = Number(match?.[2]);

  if (letter === undefined || Number.isNaN(rank)) {
    list.add(path, 'Must be a square such as "a1".');
    return undefined;
  }

  const file = letter.charCodeAt(0) - 96;
  if (file > board.files || rank < 1 || rank > board.ranks) {
    list.add(path, 'Square is outside the board.');
    return undefined;
  }

  return { file, rank };
}

/** Reads a map from names to whole numbers, such as costs. */
export function readCounts(
  list: IssueList,
  value: unknown,
  path: string,
  min: number,
  declared?: readonly string[],
): Readonly<Record<string, number>> | undefined {
  const record = readRecord(list, value, path, [], Object.keys(isObject(value) ? value : {}));
  if (record === undefined) {
    return undefined;
  }

  const entries = Object.entries(record);
  if (entries.length > modeLimits.maxResources) {
    list.add(path, `Has too many entries (at most ${String(modeLimits.maxResources)}).`);
    return undefined;
  }

  const result = new Map<string, number>();
  for (const [key, amount] of entries) {
    const name = readName(list, key, field(path, key), 'name');
    const count = readInteger(list, amount, field(path, key), min, modeLimits.maxResourceValue);
    if (name !== undefined && declared?.includes(name) === false) {
      list.add(field(path, key), 'Resource is not declared in turn.resources.');
    }

    if (name !== undefined && count !== undefined) {
      result.set(name, count);
    }
  }

  return Object.fromEntries(result);
}

/** Free JSON data (state patches, setup data) under the depth, key and size limits. */
export function readData(
  list: IssueList,
  value: unknown,
  path: string,
  reservedKeys: readonly string[] = [],
): Readonly<Record<string, unknown>> | undefined {
  const before = list.issues.length;
  checkData(list, value, path, 1);

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    if (list.issues.length === before) {
      list.add(path, 'Must be an object.');
    }

    return undefined;
  }

  for (const key of reservedKeys) {
    if (Object.hasOwn(value, key)) {
      list.add(field(path, key), 'This key is reserved by the engine.');
    }
  }

  if (list.issues.length === before && JSON.stringify(value).length > modeLimits.maxDataBytes) {
    list.add(path, `Is too large (at most ${String(modeLimits.maxDataBytes)} characters).`);
  }

  return list.issues.length === before ? (value as Json) : undefined;
}

function checkData(list: IssueList, value: unknown, path: string, depth: number): void {
  if (value === null || typeof value === 'boolean') {
    return;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      list.add(path, 'Must be a finite number.');
    }

    return;
  }

  if (typeof value === 'string') {
    if (value.length > modeLimits.maxDataBytes) {
      list.add(path, 'Text is too long.');
    }

    return;
  }

  if (depth > modeLimits.maxDataDepth) {
    list.add(path, `Is nested deeper than ${String(modeLimits.maxDataDepth)} levels.`);
    return;
  }

  if (Array.isArray(value)) {
    if (value.length > modeLimits.maxDataKeys) {
      list.add(path, `Has too many entries (at most ${String(modeLimits.maxDataKeys)}).`);
      return;
    }

    value.forEach((entry: unknown, index) => {
      checkData(list, entry, item(path, index), depth + 1);
    });
    return;
  }

  if (!isObject(value)) {
    list.add(path, 'Must be JSON data.');
    return;
  }

  const keys = Object.keys(value);
  if (keys.length > modeLimits.maxDataKeys) {
    list.add(path, `Has too many keys (at most ${String(modeLimits.maxDataKeys)}).`);
    return;
  }

  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      list.add(field(path, key), 'This key is not allowed.');
    } else {
      checkData(list, value[key], field(path, key), depth + 1);
    }
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface KeySpec {
  readonly required?: readonly string[];
  readonly optional?: readonly string[];
}

/** An object that has a `type` naming one of the shapes in `shapes`. */
export function readTyped(
  list: IssueList,
  value: unknown,
  path: string,
  shapes: Readonly<Record<string, KeySpec>>,
): { readonly type: string; readonly record: Json } | undefined {
  if (!isObject(value)) {
    list.add(path, 'Must be an object.');
    return undefined;
  }

  const type = readChoice(list, value.type, field(path, 'type'), Object.keys(shapes));
  const spec = type === undefined ? undefined : shapes[type];
  if (type === undefined || spec === undefined) {
    return undefined;
  }

  const record = readRecord(list, value, path, ['type', ...(spec.required ?? [])], spec.optional);
  return record === undefined ? undefined : { type, record };
}
