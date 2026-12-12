<div align="center">

# Chesschemy

**A TypeScript chess engine for standard chess and programmable variants.**

[![npm version](https://img.shields.io/npm/v/chesschemy.svg?style=for-the-badge&color=cb3837)](https://www.npmjs.com/package/chesschemy)
[![npm downloads](https://img.shields.io/npm/dm/chesschemy.svg?style=for-the-badge&color=0ea5e9)](https://www.npmjs.com/package/chesschemy)
[![types](https://img.shields.io/npm/types/chesschemy.svg?style=for-the-badge&color=3178c6)](https://www.npmjs.com/package/chesschemy)
[![CI](https://img.shields.io/github/actions/workflow/status/ognirmal/chesschemy/ci.yml?branch=main&label=CI&style=for-the-badge)](https://github.com/ognirmal/chesschemy/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-16a34a.svg?style=for-the-badge)](LICENSE)

[Install](#install) · [Quick Start](#quick-start) · [Guides](#guides) · [API](docs/public-api.md)

</div>

Chesschemy gives you deterministic rules, legal move generation, check
filtering, state transitions, validation, FEN helpers, and JSON-friendly
serialization, plus nine variants, clocks, draw offers, server-side action
checking and per-player views. It does not include a renderer, network server,
database, auth, matchmaking, AI opponent, or UI.

Use it when you want to build a chess-like game and keep your application code
focused on presentation and product behavior.

## Install

```sh
npm install chesschemy
```

Package basics:

- Node.js 20 or newer
- ESM and CommonJS builds
- TypeScript declarations included
- Side-effect free package for tree-shaking

## Quick Start

```ts
import { createGame, makeMove, getLegalDestinations, getActivePlayer } from 'chesschemy';

let game = createGame();

console.log(getActivePlayer(game)); // "white"
console.log(getLegalDestinations(game, 'e2')); // ['e3', 'e4']

game = makeMove(game, 'e2', 'e4');

console.log(getActivePlayer(game)); // "black"
```

You can also pass one move string:

```ts
game = makeMove(game, 'Nf3'); // SAN
game = makeMove(game, 'e7e5'); // coordinate notation
```

Most board APIs accept algebraic squares such as `'e4'` and numeric coordinates
such as `{ file: 5, rank: 4 }`.

## Breaking Changes In 1.0 (unreleased)

1.0 uses one name per action. Old names are removed.

| 0.7                                | 1.0                                |
| ---------------------------------- | ---------------------------------- |
| `Game`                             | `createGame`                       |
| `createVariantGame`                | `createCustomGame`                 |
| `move`                             | `makeMove`                         |
| `validate`                         | `validateMove`                     |
| `useAbility`                       | `activateAbility`                  |
| `moves`                            | `getLegalDestinations`             |
| `legalMoves`                       | `getLegalMoves`                    |
| `pieceAt`                          | `getPieceAt`                       |
| `turn`                             | `getActivePlayer`                  |
| `result` (string)                  | `getResult` (`GameResult` object)  |
| `fen`, `fromFen`                   | `formatFen`, `parseFen`            |
| `moveSan`                          | `parseSan`                         |
| `save`, `load`                     | `serializeGame`, `deserializeGame` |
| `isCheck`                          | `isInCheck`                        |
| `PseudoLegalMove`                  | `Move`                             |
| `PieceInstance`, `PieceDefinition` | `Piece`, `PieceType`               |
| `definitionId`, `pieceDefinitions` | `typeId`, `pieceTypes`             |
| `promotionDefinitionId`            | `promotionTypeId`                  |
| piece type `rank`                  | `setupRank`                        |
| `state.status`, `GameStatus`       | `state.result`, `GameResult`       |
| `PieceStatus`                      | `StatusEffect`                     |

Saved games use serialization version 3. Saves from older versions cannot be loaded.

Breaking: `deserializeGame(save, { modes })` is replaced by `deserializeGame(save, { library })`.
The library is a `ModeLibrary` from `chesschemy/modes` that holds every mode version your saved
games need. Standard chess is always known. A save from a JSON mode also records the fingerprint of
the content it was played with, and loading fails if the registered mode differs. See
[JSON Modes](docs/json-modes.md#versions-and-saved-games).

```ts
import { ModeLibrary } from 'chesschemy/modes';

const library = new ModeLibrary([spellduelV1, spellduelV2]);
const restored = deserializeGame(JSON.parse(text), { library });
```

## What It Supports

- Standard 8x8 chess initial state
- Legal move generation with check filtering
- Castling, en passant, and promotion
- Checkmate, stalemate, and insufficient-material detection
- Custom pieces and movement patterns
- Active, passive, and triggered abilities
- Statuses, cooldowns, and built-in effect helpers
- Board query helpers for UI integration
- Chess960, King of the Hill, Three-check, Atomic, Horde, Antichess, Racing Kings,
  Crazyhouse and Fog of War
- JSON modes that are safe to load from players
- Clocks, resign and draw offers, server validation, player views and animation events
- Replay, undo, PGN and a browser build
- Standard chess FEN import/export
- JSON-friendly game-state serialization

Games have two players. A king is optional: a mode decides which pieces are royal.
`createCustomGame` uses standard chess rules, so it needs one king per player.

## Custom Variants

Custom variants are built with piece types, movement patterns, abilities,
effects, and an explicit initial position.

```ts
import { createCustomGame } from 'chesschemy';
import type { MoveCandidate, PieceBehaviorContext } from 'chesschemy/movement';
import { BasePiece } from 'chesschemy/pieces';

class Wizard extends BasePiece {
  public readonly id = 'wizard';
  public readonly displayName = 'Wizard';

  public override generateMoves(context: PieceBehaviorContext): readonly MoveCandidate[] {
    return this.step(context, 'diagonal');
  }
}

const wizard = new Wizard();

const game = createCustomGame({
  board: { files: 8, ranks: 8 },
  pieces: [
    {
      id: 'white-wizard',
      typeId: 'wizard',
      owner: 'white',
      position: { file: 4, rank: 1 },
    },
    {
      id: 'white-king',
      typeId: 'king',
      owner: 'white',
      position: { file: 5, rank: 1 },
    },
    {
      id: 'black-king',
      typeId: 'king',
      owner: 'black',
      position: { file: 5, rank: 8 },
    },
  ],
  pieceTypes: [wizard],
  id: 'wizard-chess',
  version: '1.0.0',
  displayName: 'Wizard Chess',
});

console.log(game.mode.displayName);
```

## Import Paths

Most application code can import from the package root:

```ts
import {
  createGame,
  formatFen,
  parseFen,
  isInCheck,
  deserializeGame,
  makeMove,
  getLegalDestinations,
  getPieceAt,
  getResult,
  serializeGame,
  getActivePlayer,
  validateMove,
} from 'chesschemy';
```

```ts
const text = formatFen(game);
const fromText = parseFen(text);

const snapshot = serializeGame(game);
const restored = deserializeGame(snapshot);
```

Focused subpaths are available for variant-building APIs:

```ts
import { activateAbility } from 'chesschemy/abilities';
import { teleportSourceToTarget } from 'chesschemy/effects';
import { stepper } from 'chesschemy/movement';
```

Do not import from `src/*` or `dist/*`; those paths are not public API.

## Guides

- [Getting Started](docs/getting-started.md)
- [Variants](docs/variants.md)
- [Custom Modes](docs/custom-modes.md)
- [Web Integration](docs/web.md)
- [Simple API](docs/public-api.md)
- [Advanced API](docs/advanced-api.md)
- [Custom Pieces](docs/custom-pieces.md)
- [Abilities](docs/abilities.md)
- [Passive Abilities](docs/passive-abilities.md)
- [JSON Modes](docs/json-modes.md)
- [Architecture](docs/architecture.md)
- [Security Notes](docs/security.md)
- [Collaboration Guide](docs/collaboration.md)
- [Release Guide](docs/release.md)
- [Changelog](CHANGELOG.md)

## Development

```sh
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

Run `npm run prepublishOnly` before publishing.
