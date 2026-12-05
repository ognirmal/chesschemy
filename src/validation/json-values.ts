import { ValidationError } from '../core/errors.js';

export function validateJsonValue(value: unknown, path: string, seen = new WeakSet()): void {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return;
  }

  if (Array.isArray(value)) {
    validateJsonObjectNotSeen(value, path, seen);
    value.forEach((entry, index) => {
      validateJsonValue(entry, `${path}[${String(index)}]`, seen);
    });
    seen.delete(value);
    return;
  }

  if (isJsonObject(value)) {
    validateJsonObjectNotSeen(value, path, seen);
    for (const [key, entry] of Object.entries(value)) {
      validateJsonValue(entry, `${path}.${key}`, seen);
    }
    seen.delete(value);
    return;
  }

  throw new ValidationError(`${path} must be JSON-serializable.`);
}

function validateJsonObjectNotSeen(value: object, path: string, seen: WeakSet<object>): void {
  if (seen.has(value)) {
    throw new ValidationError(`${path} must not contain circular references.`);
  }

  seen.add(value);
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
