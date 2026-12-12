# Variants

`chesschemy/variants` ships nine ready modes. Each is an ordinary `GameMode` built
from the public API.

```ts
import { createGame, makeMove } from 'chesschemy';
import { atomicMode } from 'chesschemy/variants';

const game = makeMove(createGame({ mode: atomicMode }), 'Nc3');
```

| Mode                | How it differs from chess                                                 |
| ------------------- | ------------------------------------------------------------------------- |
| `chess960Mode`      | One of 960 shuffled back ranks, drawn from the game seed.                 |
| `kingOfTheHillMode` | Also won by walking your king to d4, e4, d5 or e5.                        |
| `threeCheckMode`    | Also won by giving check three times.                                     |
| `atomicMode`        | Captures explode. Blowing up the enemy king wins.                         |
| `hordeMode`         | 36 white pawns against a normal black army.                               |
| `antichessMode`     | Capturing is compulsory. The first player with nothing left to move wins. |
| `racingKingsMode`   | No checks. The first king to reach the eighth rank wins.                  |
| `crazyhouseMode`    | Captured pieces change sides and can be dropped back.                     |
| `fogOfWarMode`      | You see only what your pieces can reach. Capture the king to win.         |

`createVariantLibrary()` returns a `ModeLibrary` with all of them. Pass it to
`deserializeGame`, `deserializeMatch` or `loadGameRecord`:

```ts
import { deserializeGame, serializeGame } from 'chesschemy';
import { createVariantLibrary } from 'chesschemy/variants';

const restored = deserializeGame(serializeGame(game), { library: createVariantLibrary() });
```

## Chess960

```ts
import { chess960Mode, createChess960Setup } from 'chesschemy/variants';

createGame({ mode: chess960Mode, seed: 'match-42' }); // random, repeatable
createGame({ mode: chess960Mode, setup: createChess960Setup(518) }); // chosen position
```

Castle with `O-O` and `O-O-O`. FEN is for standard chess only, so save Chess960
games with `serializeGame`.

## Crazyhouse

```ts
import { applyAction } from 'chesschemy';
import { createDropAction, getPocket } from 'chesschemy/variants';

getPocket(game, 'white'); // { pawn: 1, knight: 0, ... }
game = applyAction(game, createDropAction('pawn', 'e4'));
```

## Three-check

`getChecksGiven(state, playerId)` gives the count for a scoreboard.

## Fog of war

Never send the whole state to a player. Use `getPlayerView` and
`getPlayerAnimationEvents`. See [Web Integration](web.md).

## Make your own

`createStandardMode` combines rules. The [showcase examples](../examples/modes)
include:

- **Frost Court**: bishops can freeze enemies, which can even break a check.
- **Shuffled Hill**: a Chess960 opening with a King of the Hill finish.
- **Chasm Crown**: a JSON mode on a 7x7 board with holes, shields and a blink.
- **Ember Siege**: a TypeScript mode with no king, action points, fireballs and summoning.

See [Custom Modes](custom-modes.md) to write your own.

For player-made modes use [JSON Modes](json-modes.md), which never run player code.
