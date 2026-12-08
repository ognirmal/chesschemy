import { ValidationError } from '../core/errors.js';
import type { GameMode } from '../core/mode.js';

/**
 * The modes a server knows, with every published version kept side by side. A saved
 * game names the exact version it was played under, so old versions stay registered
 * as long as saved games need them.
 */
export class ModeLibrary {
  readonly #modes = new Map<string, GameMode>();

  public constructor(modes: readonly GameMode[] = []) {
    for (const mode of modes) {
      this.register(mode);
    }
  }

  /** Adds a mode. A published version never changes, so registering it twice is an error. */
  public register(mode: GameMode): void {
    const key = getKey(mode.id, mode.version);
    if (this.#modes.has(key)) {
      throw new ValidationError(`Mode already registered: ${mode.id}@${mode.version}.`);
    }

    this.#modes.set(key, mode);
  }

  /** The mode with exactly this id and version. */
  public get(id: string, version: string): GameMode | undefined {
    return this.#modes.get(getKey(id, version));
  }

  /** The highest version of a mode. */
  public getLatest(id: string): GameMode | undefined {
    const versions = this.listVersions(id);
    const latest = versions[versions.length - 1];
    return latest === undefined ? undefined : this.get(id, latest);
  }

  /** Every registered version of a mode, lowest first. */
  public listVersions(id: string): readonly string[] {
    return [...this.#modes.values()]
      .filter((mode) => mode.id === id)
      .map((mode) => mode.version)
      .sort(compareVersions);
  }

  public list(): readonly GameMode[] {
    return [...this.#modes.values()];
  }
}

function getKey(id: string, version: string): string {
  return JSON.stringify([id, version]);
}

function compareVersions(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
