import { ValidationError } from '../core/errors.js';
import { CURRENT_SCHEMA_VERSION } from './limits.js';

type JsonObject = Record<string, unknown>;

/** Upgrades a definition from one format version to the next. */
export type ModeMigration = (definition: JsonObject) => JsonObject;

/**
 * Migrations by the version they upgrade from: `modeMigrations[1]` turns a version 1
 * definition into version 2. Format 1 is the first, so there are none yet.
 */
export const modeMigrations: Readonly<Record<number, ModeMigration>> = {};

export interface MigrateModeDefinitionOptions {
  /** The format to migrate to. Default: the format this engine reads. */
  readonly currentVersion?: number;
  /** Replaces the built-in migrations, for tests and tools. */
  readonly migrations?: Readonly<Record<number, ModeMigration>>;
}

/**
 * Brings a definition written in an older format up to the current one, so old
 * content keeps loading. The input is not changed. Input that has no schemaVersion
 * is returned as it is, and the validator reports it. A format newer than this
 * engine knows is an error.
 */
export function migrateModeDefinition(
  input: unknown,
  options: MigrateModeDefinitionOptions = {},
): unknown {
  const current = options.currentVersion ?? CURRENT_SCHEMA_VERSION;
  const migrations = options.migrations ?? modeMigrations;

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return input;
  }

  const { schemaVersion } = input as JsonObject;
  if (schemaVersion === undefined) {
    return input;
  }

  if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion) || schemaVersion < 1) {
    throw new ValidationError('schemaVersion must be a positive whole number.');
  }

  if (schemaVersion > current) {
    throw new ValidationError(
      `Mode definition format ${String(schemaVersion)} is newer than this engine reads (${String(current)}). Update the engine.`,
    );
  }

  let definition = structuredClone(input) as JsonObject;
  for (let version = schemaVersion; version < current; version += 1) {
    const migrate = Object.hasOwn(migrations, version) ? migrations[version] : undefined;
    if (migrate === undefined) {
      throw new ValidationError(
        `No migration from mode definition format ${String(version)} to ${String(version + 1)}.`,
      );
    }

    definition = { ...migrate(definition), schemaVersion: version + 1 };
  }

  return definition;
}
