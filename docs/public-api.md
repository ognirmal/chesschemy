# Simple API

This page shows the small Chesschemy API meant for most app code. The full
engine surface is documented in [Advanced API](advanced-api.md).

## Start

```ts
import {
  createGame,
  formatFen,
  parseFen,
  deserializeGame,
  makeMove,
  getLegalDestinations,
  getPieceAt,
  getResult,
  serializeGame,
  getActivePlayer,
  validateMove,
} from 'chesschemy';

let game = createGame();

console.log(getActivePlayer(game)); // "white"
console.log(getLegalDestinations(game, 'e2')); // ['e3', 'e4']

game = makeMove(game, 'e4');

console.log(getPieceAt(game, 'e4'));
console.log(getResult(game)); // { kind: 'active' }
```

## Game

```ts
const game = createGame();
```

`createGame()` creates a standard chess game.

## Move

```ts
game = makeMove(game, 'e2', 'e4');
game = makeMove(game, 'Nf3');
game = makeMove(game, 'e7e5');
```

`makeMove` accepts:

- `from` and `to` squares: `makeMove(game, 'e2', 'e4')`
- SAN: `makeMove(game, 'Nf3')`, `makeMove(game, 'O-O')`, `makeMove(game, 'a8=Q')`
- Coordinate notation: `makeMove(game, 'e2e4')`

Promotion options are supported for square moves:

```ts
game = makeMove(game, 'a7', 'a8', { promotion: 'queen' });
```

## Validate

```ts
const validation = validateMove(game, 'e2', 'e4');
const sanValidation = validateMove(game, 'Nf3');
```

`validateMove` returns `{ valid: true, move }` or `{ valid: false, reason }`.

## Moves

```ts
const destinations = getLegalDestinations(game, 'e2');
```

`getLegalDestinations` returns simple destination squares:

```ts
['e3', 'e4'];
```

Use `getLegalMoves` from the advanced API when you need full move objects.

## Board

```ts
const piece = getPieceAt(game, 'e4');
```

`getPieceAt` returns a `Piece` or `undefined`.

## Turn And Result

```ts
getActivePlayer(game); // "white"
getResult(game); // { kind: 'active' | 'draw' | 'won', ... }
```

## FEN

```ts
const text = formatFen(game);
const restored = parseFen(text);
```

Use FEN for standard chess position interchange.

## Save And Load

```ts
const snapshot = serializeGame(game);
const restored = deserializeGame(snapshot);
```

Use `serializeGame` and `deserializeGame` for Chesschemy game-state snapshots. For custom variants,
pass a library that holds their modes when loading (see [Variants](variants.md)):

```ts
import { ModeLibrary } from 'chesschemy/modes';

const restored = deserializeGame(snapshot, { library: new ModeLibrary([myMode]) });
```

## Replay And Undo

```ts
import {
  createTimeline,
  recordAction,
  undoAction,
  redoAction,
  getCurrentState,
  createGameRecord,
  loadGameRecord,
  replayActions,
} from 'chesschemy/replay';

let timeline = createTimeline(createGame());
timeline = recordAction(timeline, {
  kind: 'move',
  pieceId: 'white-pawn-5',
  to: { file: 5, rank: 4 },
});
timeline = undoAction(timeline); // back to the start
timeline = redoAction(timeline); // forward again
const state = getCurrentState(timeline);
```

- A timeline is an immutable value. Every function returns a new one, so the old
  one stays valid (handy for UI state).
- One action is one step. In a mode with several actions per turn, undo goes back
  one action, not one turn.
- `recordAction` after `undoAction` drops the undone line and starts a new one.
  `jumpToAction(timeline, n)` shows the state after `n` actions and keeps the rest
  redoable.
- `replayActions(initial, actions)` and `replayStates(initial, actions)` rebuild a
  game from a start state. A bad action throws a `ValidationError` that says which
  one failed.
- `createGameRecord(timeline)` returns JSON: the start position saved like
  `serializeGame` (mode id, version, fingerprint) plus all actions. `loadGameRecord(record, { library })`
  replays it, so a game that began from a FEN or custom setup can be restored. Unknown
  modes, changed content and illegal actions throw.

## PGN

```ts
import { createTimelineFromPgn, formatPgn, parsePgn } from 'chesschemy';

const pgn = formatPgn(timeline, { tags: { Event: 'Club Final', White: 'Ada', Black: 'Bo' } });
const loaded = createTimelineFromPgn(pgn); // one game, played into a timeline
const games = parsePgn(fileText); // many games, nothing is played yet
```

- Standard chess only. `formatPgn` throws a `ValidationError` for other boards or
  moves it cannot write in SAN.
- It writes the moves up to the state the timeline shows, so `undoAction` first to
  export an earlier point. `Result` always comes from the game, `SetUp` and `FEN`
  are added when the game did not start from the standard position.
- `parsePgn` returns `{ tags, moves, result }` per game. `createTimelineFromPgn`
  starts from the `FEN` tag when there is one, and an illegal move throws an error
  that names its number (`PGN move 3 (Ke3) failed: ...`). Text with several games
  is refused: pick one from `parsePgn` and pass it in.
- Comments, variations and annotations are dropped when reading.

## Randomness

Games with chance take a seed. The same seed and actions always give the same game.

```ts
const game = createGame({ mode, seed: matchSeed }); // a number or any string

// In a mode, for a random starting position:
setup: ({ random }) => createPositionFrom(random.shuffle(pieceTypeIds));

// In an effect or custom action:
const roll = drawGameRandomInteger(state, 6); // 0 to 5
return roll.state; // keep this state, or the next draw repeats the value
```

- `state.random` holds the seed and the number of values drawn. Saves and game
  records keep it, so loading and replaying give the same rolls.
- A mode that draws without a seed throws a `ValidationError`.
- Passing `setup` to `createGame` skips the mode's setup and its draws.
- Outside a game, use `createRandomState`, `drawRandomInteger` and `shuffleRandomly`.
- The generator is not cryptographically secure. A server picks an unpredictable
  seed per game and never sends `state.random` to players, because it reveals
  every future roll.

## Performance

Lookups by square and by piece id are indexed. States are immutable, so replace
the piece list instead of changing it in place, or lookups return stale answers.
After `npm run build`, `npm run bench` times move generation, board queries and
effect resolution, and fails when a case is over its budget. CI runs it.

## Simple Exports

- `createGame`
- `makeMove`
- `getLegalDestinations`
- `validateMove`
- `getPieceAt`
- `getLegalMoves`
- `formatFen`
- `parseFen`
- `serializeGame`
- `deserializeGame`
- `getResult`
- `getActivePlayer`
