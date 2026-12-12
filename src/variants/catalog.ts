import type { GameMode } from '../core/index.js';
import { ModeLibrary } from '../modes/index.js';
import { antichessMode } from './antichess.js';
import { atomicMode } from './atomic.js';
import { chess960Mode } from './chess960.js';
import { crazyhouseMode } from './crazyhouse.js';
import { fogOfWarMode } from './fog-of-war.js';
import { hordeMode } from './horde.js';
import { kingOfTheHillMode } from './king-of-the-hill.js';
import { racingKingsMode } from './racing-kings.js';
import { threeCheckMode } from './three-check.js';

/** Every built-in variant. */
export const variantModes: readonly GameMode[] = Object.freeze([
  chess960Mode,
  kingOfTheHillMode,
  threeCheckMode,
  atomicMode,
  hordeMode,
  antichessMode,
  racingKingsMode,
  crazyhouseMode,
  fogOfWarMode,
]);

/** A new library with every built-in variant, for `deserializeGame` and friends. */
export function createVariantLibrary(): ModeLibrary {
  return new ModeLibrary(variantModes);
}
