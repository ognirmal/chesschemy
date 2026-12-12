import type { Action, Coordinate } from '../core/types.js';

export type ParsedAction =
  { readonly ok: true; readonly action: Action } | { readonly ok: false; readonly reason: string };

const allKeys = [
  'kind',
  'pieceId',
  'abilityId',
  'target',
  'to',
  'promotionTypeId',
  'castleSide',
  'data',
] as const;

// Built-in kinds take only their own fields, so nothing extra reaches the history.
const keysByKind: Readonly<Record<string, readonly string[]>> = {
  move: ['kind', 'pieceId', 'to', 'promotionTypeId', 'castleSide'],
  ability: ['kind', 'pieceId', 'abilityId', 'target'],
  pass: ['kind'],
};

const kindPattern = /^[a-z][a-z0-9-]{0,47}$/u;
const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_TEXT = 128;
const MAX_SQUARE = 1000;
const MAX_DATA_DEPTH = 4;
const MAX_DATA_VALUES = 64;

class Rejected extends Error {}

/**
 * Reads an action sent by a client. Only the shape is checked: whether the move
 * is legal is decided when it is applied. Never throws.
 */
export function parseAction(input: unknown): ParsedAction {
  try {
    return { ok: true, action: readAction(input) };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Rejected ? error.message : 'The action could not be read.',
    };
  }
}

function readAction(input: unknown): Action {
  const source = readObject(input, 'action');
  const { kind } = source;
  if (typeof kind !== 'string' || !kindPattern.test(kind)) {
    throw new Rejected('An action needs a kind.');
  }

  const allowed: readonly string[] = Object.hasOwn(keysByKind, kind)
    ? (keysByKind[kind] ?? [])
    : allKeys;
  const unknown = Object.keys(source).find((key) => !allowed.includes(key));
  if (unknown !== undefined) {
    throw new Rejected(`Unknown field for a ${kind} action: ${unknown.slice(0, 48)}`);
  }

  const action: Record<string, unknown> = { kind };
  for (const key of allowed) {
    const value = source[key];
    if (key === 'kind' || value === undefined) {
      continue;
    }

    if (key === 'to' || key === 'target') {
      action[key] = readSquare(value, key);
    } else if (key === 'data') {
      action[key] = readData(readObject(value, key), 1, { values: 0 });
    } else if (key === 'castleSide') {
      if (value !== 'kingSide' && value !== 'queenSide') {
        throw new Rejected('castleSide must be kingSide or queenSide.');
      }

      action[key] = value;
    } else {
      action[key] = readText(value, key);
    }
  }

  return action as unknown as Action;
}

function readObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Rejected(`${name} must be an object.`);
  }

  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Rejected(`${name} must be a plain object.`);
  }

  return value as Record<string, unknown>;
}

function readText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_TEXT) {
    throw new Rejected(`${name} must be a short, non-empty string.`);
  }

  return value;
}

function readSquare(value: unknown, name: string): Coordinate {
  const square = readObject(value, name);
  const { file, rank } = square;
  const isIndex = (part: unknown): part is number =>
    typeof part === 'number' && Number.isInteger(part) && part >= 1 && part <= MAX_SQUARE;

  if (Object.keys(square).length !== 2 || !isIndex(file) || !isIndex(rank)) {
    throw new Rejected(`${name} must be a square with a whole-number file and rank.`);
  }

  return { file, rank };
}

function readData(value: unknown, depth: number, seen: { values: number }): unknown {
  seen.values += 1;
  if (depth > MAX_DATA_DEPTH || seen.values > MAX_DATA_VALUES) {
    throw new Rejected('Action data is too large.');
  }

  if (value === null || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.length <= MAX_TEXT) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, MAX_DATA_VALUES + 1).map((item) => readData(item, depth + 1, seen));
  }

  return Object.fromEntries(
    Object.entries(readObject(value, 'data')).map(([key, item]) => {
      if (unsafeKeys.has(key) || key.length > MAX_TEXT) {
        throw new Rejected('Action data has a key that is not allowed.');
      }

      return [key, readData(item, depth + 1, seen)];
    }),
  );
}
