# Advanced API

This page documents the full public engine surface. For common app code, start
with [Simple API](public-api.md).

Chesschemy exposes the package root and domain subpaths through `package.json`.
Import from these entry points:

```ts
import { createGame, makeMove } from 'chesschemy';
import { activateAbility } from 'chesschemy/abilities';
import { stepper } from 'chesschemy/movement';
```

Do not import from `dist/*` or `src/*` in application code. Those paths are not
part of the compatibility contract.

## Root Export

The package root exposes the simple API plus a few common extension helpers:

```ts
import {
  createGame,
  createCustomGame,
  definePiece,
  makeMove,
  getLegalDestinations,
  formatFen,
  parseFen,
  serializeGame,
  deserializeGame,
  activateAbility,
} from 'chesschemy';
```

Use subpaths for the full engine APIs.

## Core

Subpath: `chesschemy/core`

Primary values:

- `createGame(options?)`: create and validate a standard game or validate a
  supplied initial state.
- `createCustomGame(options)`: create and validate a custom two-player,
  king-based variant state.
- `ValidationError`: thrown by fail-fast APIs when input is invalid.
- Coordinate helpers: `coordinateKey`, `isCoordinateInsideBoard`,
  `isSameCoordinate`.
- Square helpers: `parseSquare`, `formatSquare`, `toCoordinate`.
- State types: `GameState`, `Piece`, `Coordinate`, `BoardSpec`,
  `TurnState`, `GameResult`, `MoveAction`, `AbilityAction`, `Move`,
  `AlgebraicSquare`, `SquareInput`, and related aliases.

```ts
import { createGame, formatSquare, isCoordinateInsideBoard, parseSquare } from 'chesschemy/core';

const game = createGame();
const onBoard = isCoordinateInsideBoard({ file: 5, rank: 4 }, game.board);
const e4 = parseSquare('e4');
const square = formatSquare(e4);
```

Coordinates are one-based. Standard `e4` is `{ file: 5, rank: 4 }`. Most board
APIs accept either algebraic squares such as `'e4'` or numeric coordinates.

## Rules

Subpath: `chesschemy/rules`

Move APIs:

- `generateLegalMoves(state, options?)`: all legal moves for a player.
- `validateMove(state, ...)`: returns a discriminated validation result.
- `makeMove(state, ...)`: validates, applies, resolves triggered abilities,
  updates the result, and returns the next state.
- Both accept a piece input (`{ pieceId, to }`), a square input
  (`{ from, to }`), `from, to, options?`, or a SAN / coordinate string.
- `formatSan(state, move)`: format a legal move as SAN.
- `parseSan(state, san)`: resolve SAN to the matching legal move.

Check and outcome APIs:

- `isInCheck(state, playerId?)`
- `isSquareAttacked(state, square, byPlayer)`
- `isCheckmate(state, playerId?)`
- `isStalemate(state, playerId?)`
- `isInsufficientMaterial(state)`
- `getGameOutcome(state)`
- `applyAction`, `validateAction`, `getLegalActions`: the single path by which a game advances
- Objectives: `checkmate`, `stalemate`, `royalCaptured`, `eliminated`, `reachSquare`, `fiftyMoveRule`, `threefoldRepetition`

```ts
import { makeMove, validateMove } from 'chesschemy/rules';

const input = { pieceId: 'white-pawn-5', to: { file: 5, rank: 4 } };
const result = validateMove(game, input);

const nextGame = result.valid ? makeMove(game, input) : game;
const nextGameBySquare = makeMove(game, 'e2', 'e4');
const nextGameBySan = makeMove(game, 'Nf3');
```

`makeMove` throws `ValidationError` when the input does not match exactly one
legal move. Square inputs follow the same rules after resolving the piece on the
`from` square.

## Queries

Subpath: `chesschemy/queries`

Use query helpers for UI selection, move highlighting, and board inspection:

- `getPieceAt(state, square)`
- `getPieceById(state, pieceId)`
- `getPiecesForPlayer(state, playerId)`
- `getActivePlayerPieces(state)`
- `isOccupied(state, square)`
- `isOccupiedByPlayer(state, square, playerId)`
- `isOccupiedByOpponent(state, square, playerId?)`
- `getLegalMovesForPiece(state, pieceId)`
- `getLegalMoves(state, square)`
- `getLegalDestinations(state, square)`
- `getLegalDestinationsForPiece(state, pieceId)`

```ts
import { getLegalDestinations, getPieceAt } from 'chesschemy/queries';

const selected = getPieceAt(game, 'e2');
const destinations = getLegalDestinations(game, 'e2');
```

## Pieces

Subpath: `chesschemy/pieces`

Piece APIs define reusable behavior for custom variants:

- `BasePiece`: class base for custom piece types.
- `definePiece(config)`: compact helper for small `PieceType` objects.
- `PieceRegistry`: small registry with duplicate-id validation.
- `standardPieceTypes`: built-in definitions for `king`, `queen`, `rook`,
  `bishop`, `knight`, and `pawn`.
- Types: `PieceType`, `DefinePieceConfig`, `SetupRank`.

Choose the definition style by complexity:

- Use `BasePiece` as the primary style for pieces with custom movement
  composition, state-dependent guards, shared class helpers, multiple abilities,
  or behavior that is easier to read as named methods.
- Use `definePiece` for simple pieces with static movements, static abilities,
  or one or two concise callbacks.
- Use `PieceRegistry` when application code needs explicit registration and
  lookup outside `createCustomGame`.

```ts
import type { MoveCandidate, PieceBehaviorContext } from 'chesschemy/movement';
import { BasePiece } from 'chesschemy/pieces';

class Archer extends BasePiece {
  public readonly id = 'archer';
  public readonly displayName = 'Archer';

  public override generateMoves(context: PieceBehaviorContext): readonly MoveCandidate[] {
    return this.leap(context, 'knight');
  }
}

const archer = new Archer();
```

```ts
import { leaper } from 'chesschemy/movement';
import { definePiece } from 'chesschemy/pieces';

const camel = definePiece({
  id: 'camel',
  displayName: 'Camel',
  setupRank: 'frontRank',
  movements: [
    leaper({
      offsets: [
        [1, 3],
        [3, 1],
        [-1, 3],
        [-3, 1],
      ],
    }),
  ],
});
```

Standard chess piece movement is implemented by the rules engine. Custom pieces
use their own movement definitions.

`setupRank` is optional placement metadata for variant setup UIs and app-level
validation. It accepts `'backRank'`, `'frontRank'`, or a positive integer. The
engine validates the metadata shape but leaves actual placement enforcement to
application code.

## Movement

Subpath: `chesschemy/movement`

Movement primitives generate target squares for custom pieces:

- `leaper(options)`: fixed offsets, including `pattern: 'knight'`.
- `stepper(options)`: one square in a direction set or explicit offsets.
- `slider(options)`: repeated movement in a direction set or explicit offsets,
  optionally limited by `maxSteps`.
- `stationary()`: no generated targets.
- Types: `MovementPattern`, `MovementContext`, `PieceBehaviorContext`,
  `MoveCandidate`, `Offset`, `DirectionSet`.

Direction sets are `orthogonal`, `diagonal`, and `all`.

```ts
import { slider, stepper } from 'chesschemy/movement';

const rookLike = slider({ directions: 'orthogonal' });
const kingLike = stepper({ directions: 'all' });
```

## Abilities

Subpath: `chesschemy/abilities`

Ability APIs:

- `validateAbility(state, input)`: validate an active ability without throwing.
- `activateAbility(state, input)`: validate and apply an active ability.
- `canCaptureTarget(state, attacker, targetPiece)`: evaluate passive capture
  hooks.
- Builders: `createActiveAbility`, `createTriggeredAbility` (`on`, `when`,
  `targetFrom`) and `createCapturePrevention` (`of: 'self' | 'allies'`, `within`,
  `by`).
- Conditions, each returning a `Condition`: `allOf`, `anyOf`, `negate`,
  `hasSourceStatus`, `hasResource`, `isTurnOf`, `matchesEventPiece`.
- Types: `AbilityDefinition`, `AbilityInput`, `AbilityValidationResult`,
  `AbilityContext`, `PassiveCaptureContext`, `AbilityTargetRules`.

Ability kinds:

- `active`: called by application code with `activateAbility`.
- `passive`: always-on hooks such as `canCapture`.
- `triggered`: resolved from deterministic engine events.

```ts
import { activateAbility } from 'chesschemy/abilities';
import { teleportSourceToTarget } from 'chesschemy/effects';

const blink = {
  id: 'blink',
  kind: 'active',
  displayName: 'Blink',
  target: { range: 3, occupancy: 'empty' },
  effects: [teleportSourceToTarget()],
} as const;

const nextGame = activateAbility(game, {
  pieceId: 'white-teleporter',
  abilityId: 'blink',
  target: { file: 6, rank: 5 },
});
```

Active and triggered abilities enforce king safety unless
`allowsSelfCheck: true` is set on the ability.

## Effects

Subpath: `chesschemy/effects`

Built-in effect helpers:

- `teleportSourceToTarget(options?)`
- `removeSource(options?)`
- `removeTargetPiece(options?)`
- `updateSourceState(patch, options?)`
- `updateTargetPieceState(patch, options?)`
- `addSourceStatus(status, options?)`
- `addTargetStatus(status, options?)`
- `removeSourceStatus(statusId, options?)`
- `removeTargetStatus(statusId, options?)`
- `setSourceAbilityCooldown(abilityId, duration, options?)`
- Types: `EffectDefinition`, `EffectContext`, `EffectOptions`.

Effects are plain state-transition objects with an `apply(context)` function.
Built-in effects do not mutate kings.

## Statuses

Subpath: `chesschemy/statuses`

Status APIs work with `Piece.state.statuses`:

- `getPieceStatuses(piece)`
- `getPieceStatus(piece, statusId)`
- `hasPieceStatus(piece, statusId)`
- `withAddedPieceStatus(piece, status)`
- `withRemovedPieceStatus(piece, statusId)`
- `tickPieceStatuses(piece)`
- `createStatus(id, { duration, data })`: build a status and check its fields.
- `getAbilityCooldownStatusId(abilityId)`
- `hasAbilityCooldown(piece, abilityId)`
- Type: `StatusEffect`

Finite statuses have positive integer `duration` values. Kings are status
immune.

## Events

Subpath: `chesschemy/events`

Public type:

- `GameEvent`

Current event kinds include `action:accepted`, `ability:used`, `piece:moved`,
`piece:captured`, `piece:added`, `piece:removed`, `status:added` and `turn:ended`.
Triggered abilities receive events through their ability context.

- `getEventPiece(event, role)`: the `subject` or `capturer` piece of an event.
- `getEventSquare(context, square)`: a square of the event (`source`,
  `event-piece`, `event-capturer`, `event-from`, `event-to` or `event-at`), used
  by `targetFrom`.

## Serialization

Subpath: `chesschemy/serialization`

State snapshot APIs:

- `serializeGame(state)`
- `deserializeGame(serialized, options?)`
- `SERIALIZATION_VERSION`
- Types: `SerializedGame`, `SerializableGame`,
  `DeserializeGameOptions`.

FEN APIs:

- `STARTING_FEN`
- `formatFen(state)`
- `parseFen(fen)`

`deserializeGame(serialized, { library })`: `library` is a `ModeLibrary` that holds
every mode version the saved games need. Standard chess is always known, so a save of
it loads without a library. The option `library` replaces the earlier `modes` option
(breaking).

- The saved `mode` is `{ id, version, fingerprint? }`. The mode is looked up by exact
  id and version; an unknown one throws `Unknown game mode: <id>@<version>`.
- When the save has a `fingerprint`, it must equal the registered mode's
  `fingerprint`, or loading throws an error that names both. Saves without a
  fingerprint (code modes) are not checked.
- `state.history` is kept, so folding `applyAction` over it from `createGame({ mode })`
  with the same mode version reproduces the saved state.

Use `serializeGame` for custom variants. The payload intentionally omits piece
definitions, ability callbacks, and effect functions; the library supplies them when
restoring. Use `formatFen` for standard chess positions.

## Modes

Subpath: `chesschemy/modes`

- `standardMode`: standard chess as an ordinary `GameMode`.
- `createStandardMode(options)`: standard rules with a custom id, players or piece types.
- `createStandardSetup()`, `getStandardData(state)`: starting position and typed access to castling and en passant data.
- `ModeLibrary`: the modes a server knows, every published version side by side.
  `new ModeLibrary(modes?)`, `register(mode)` (throws on a duplicate id and version),
  `get(id, version)`, `getLatest(id)` (highest semver, so `1.10.0` is after `1.9.0`),
  `listVersions(id)` and `list()`. Unknown ids and versions give `undefined` or an
  empty list. Pass it to `deserializeGame` as `{ library }`.

A `GameMode` (see `defineMode` in `chesschemy/core`) bundles the board, piece types, action types, turn policy, objectives and rule hooks. Most applications should call `createGame()`.

## Content

Subpath: `chesschemy/content`

JSON modes, safe to load from untrusted sources. See [JSON Modes](json-modes.md).

- `validateModeDefinition(input)`: check unknown input without throwing; returns
  `{ valid: true, definition }` or `{ valid: false, issues }`.
- `parseModeDefinition(text)`: parse and validate JSON text; throws a
  `ValidationError` that lists every issue.
- `createModeFromDefinition(definition)`: validate again and build a `GameMode`.
- `formatModeIssues(issues)`, `modeVocabulary`, `modeLimits`,
  `CURRENT_SCHEMA_VERSION`.
- `getModeFingerprint(definition)`: 16 hex characters that identify the content of a
  definition. It ignores key order and is the same for an old-format definition and
  its migrated form. `createModeFromDefinition` stores it as `GameMode.fingerprint`.
- `migrateModeDefinition(input, { currentVersion?, migrations? })`: upgrade a
  definition from an older `schemaVersion` without changing the input.
  `validateModeDefinition` does this first. `modeMigrations` holds the engine's
  migrations, none yet. Types: `ModeMigration`, `MigrateModeDefinitionOptions`.
- Types: `ModeDefinition`, `ModeIssue`, `ModeDefinitionResult`, and the spec types
  for pieces, abilities, conditions, effects and objectives.

## Validation

Subpath: `chesschemy/validation`

- `validateGameState(state)`: throws `ValidationError` when a state violates
  engine invariants.

Validation currently enforces positive board dimensions, unique piece ids, known
piece types, on-board placement, no overlapping pieces, JSON-friendly
piece state, exactly two players, turn and resource counters, and JSON-friendly mode data. The mode adds its own checks; standard chess requires exactly one king per player, non-adjacent kings and consistent castling and en passant data.

## Public But Lower Level

Some exports are useful for advanced integration, but most applications will not
need them directly:

- `PieceRegistry` is a small helper for definition lookup.
- `canCaptureTarget` evaluates passive capture hooks for custom rules logic.

## Internal APIs

The following engine internals are intentionally not exposed through public
barrels and should not be documented as consumer APIs: raw move application,
castling implementation helpers, pseudo-legal move generation, internal
movement board queries, and triggered-ability resolution.

## Web And Variant Subpaths

- `chesschemy/variants`: the built-in variants. See [Variants](variants.md).
- `chesschemy/server`, `chesschemy/views`, `chesschemy/match` and
  `chesschemy/browser`: see [Web Integration](web.md).
- `chesschemy/replay`: replay, undo and game records. See [Simple API](public-api.md).
