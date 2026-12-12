# Custom Modes In TypeScript

A mode is a plain object that describes a whole game. Use TypeScript when you want
full control. For modes uploaded by players, use [JSON Modes](json-modes.md), which
never run their code.

A complete example that uses every part below is
[Ember Siege](../examples/modes/ember-siege.ts).

## Two starting points

**Change chess.** `createStandardMode` keeps check, castling and draws, and you add
or replace what you need.

```ts
import { leaper } from 'chesschemy/movement';
import { createStandardMode, createStandardSetup } from 'chesschemy/modes';
import { definePiece } from 'chesschemy/pieces';

const camel = definePiece({
  id: 'camel',
  displayName: 'Camel',
  movements: [
    leaper({
      offsets: [
        [1, 3],
        [3, 1],
        [-1, 3],
        [-3, 1],
        [1, -3],
        [3, -1],
        [-1, -3],
        [-3, -1],
      ],
    }),
  ],
});

export const camelChess = createStandardMode({
  id: 'camel-chess',
  version: '1.0.0',
  displayName: 'Camel Chess',
  pieceTypes: [camel],
  // Camels in place of the knights.
  setup: () =>
    createStandardSetup(['rook', 'camel', 'bishop', 'queen', 'king', 'bishop', 'camel', 'rook']),
});
```

**Start from nothing.** `defineMode` from `chesschemy/core` has no chess rules
unless you add them.

```ts
import { createGame } from 'chesschemy';
import { defineMode } from 'chesschemy/core';
import { stepper } from 'chesschemy/movement';
import { definePiece } from 'chesschemy/pieces';
import { eliminated } from 'chesschemy/rules';

const mode = defineMode({
  id: 'skirmish',
  version: '1.0.0',
  displayName: 'Skirmish',
  board: { files: 5, ranks: 5 },
  players: ['white', 'black'],
  pieceTypes: [
    definePiece({ id: 'guard', displayName: 'Guard', movements: [stepper({ directions: 'all' })] }),
  ],
  objectives: [eliminated],
  setup: () => ({
    pieces: [
      { id: 'w1', typeId: 'guard', owner: 'white', position: { file: 3, rank: 1 } },
      { id: 'b1', typeId: 'guard', owner: 'black', position: { file: 3, rank: 5 } },
    ],
  }),
});

const game = createGame({ mode });
```

## What you can customise

| Part                | Where                                                        |
| ------------------- | ------------------------------------------------------------ |
| Board size, holes   | `board: { files, ranks, blocked }`                           |
| Movement            | `movements`, or your own `generateMoves`                     |
| Attack shape        | `attacksSquare`                                              |
| Abilities           | `abilities`, or `getAbilities` to vary them by state         |
| Effects             | any `{ id, description, apply }` object                      |
| Royal and immunity  | `royal: true`, `tags: ['immune']`                            |
| New action kinds    | `actions`: `{ kind, cost, generate, apply }`                 |
| Turns and resources | `turn`: `resources`, `getCost`, `afterAction`, `allowPass`   |
| Winning and drawing | `objectives`: `{ id, check }`, the first result wins         |
| Rule changes        | `rules`: `filterMoves`, `afterMove`, `isMoveAllowed`, others |
| Extra mode data     | `setup().data`, read from `state.data`                       |
| Hidden information  | `rules.getVisibleSquares`                                    |

Types for all of these are exported from `chesschemy/core`, `chesschemy/pieces`,
`chesschemy/abilities` and `chesschemy/effects`.

## Rules to follow

- **Be deterministic and pure.** Return new objects; never change the state you
  are given. Use the game's seed for chance, never `Math.random` or the clock.
- **Keep state as JSON.** `state.data` and `piece.state` are saved with the game.
- **Give new pieces unique ids.**
- **Bump `version`** when the rules change, and keep old versions for old saves.
- **Validate your data** in `rules.validateState` if a damaged save could break your mode.

## Save and load

Saves hold no code, so pass the mode back in a library:

```ts
import { deserializeGame, serializeGame } from 'chesschemy';
import { ModeLibrary } from 'chesschemy/modes';

const restored = deserializeGame(serializeGame(game), { library: new ModeLibrary([mode]) });
```

## Limits

- Exactly two players, on a rectangular board that may have holes.
- Passive abilities have one hook, `canCapture`.
- Events are a fixed set, so a new action reports itself with those events.
- Reaction windows do not nest.
- A custom action sent through `submitAction` may use `pieceId`, `abilityId`,
  `target`, `to`, `promotionTypeId`, `castleSide` and a small `data` object.
- SAN, FEN and PGN are for chess notation and do not describe custom modes.
