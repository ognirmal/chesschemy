import { createGame, getLegalActions } from 'chesschemy';

import { chasmCrownMode } from './modes/chasm-crown.js';
import { frostCourtMode } from './modes/frost-court.js';
import { shuffledHillMode } from './modes/shuffled-hill.js';

// After `npm run build`: npx vite-node examples/showcase-modes.ts
for (const mode of [frostCourtMode, shuffledHillMode, chasmCrownMode]) {
  // The seed fixes the random opening, so the same seed replays the same game.
  const game = createGame({ mode, seed: 'match-42' });

  console.log(`${mode.displayName}: ${String(getLegalActions(game).length)} opening choices`);
}
