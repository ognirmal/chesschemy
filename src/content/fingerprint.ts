import { ValidationError } from '../core/errors.js';
import { stableStringify } from '../core/stable-json.js';
import type { ModeDefinition } from './mode-definition.js';
import { formatModeIssues, validateModeDefinition } from './validate-mode-definition.js';

/**
 * A short hash of a definition, 16 hex characters. Equal content gives an equal
 * fingerprint whatever the key order, and a definition written in an older format
 * hashes like its migrated form. It detects changes; it is not a security feature.
 */
export function getModeFingerprint(definition: unknown): string {
  const result = validateModeDefinition(definition);
  if (!result.valid) {
    throw new ValidationError(formatModeIssues(result.issues));
  }

  return hashDefinition(result.definition);
}

/** For a definition that was already validated and migrated. */
export function hashDefinition(definition: ModeDefinition): string {
  const bytes = new TextEncoder().encode(stableStringify(definition));
  let hash = 0xcbf29ce484222325n;

  for (const byte of bytes) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }

  return hash.toString(16).padStart(16, '0');
}
