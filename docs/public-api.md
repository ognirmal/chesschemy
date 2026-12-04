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
reattach piece types when loading:

```ts
const restored = deserializeGame(snapshot, { pieceTypes });
```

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
