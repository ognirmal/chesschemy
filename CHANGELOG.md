# Changelog

## 1.0.0-beta.1 - 2026-12-12

### Changed

- Breaking: renamed the public API to one name per action and removed duplicate
  aliases. See the migration table in the README.
- Breaking: `getResult` returns the `GameResult` object instead of a string, and
  `GameState.status` is now `GameState.result`.
- Breaking: serialization version is now 3. Saves from older versions cannot be loaded.
- Renamed source files to kebab-case. Package subpaths are unchanged.
- A frozen piece can no longer use active abilities, and a `cooldown:<abilityId>`
  status now blocks that ability (active and triggered) in the engine instead of
  relying on `canActivate`. Passive and triggered abilities of frozen pieces still
  work. Cooldown rejections now report `Ability <id> is on cooldown.`

- Breaking: the generic core. `ruleset` and `presets` are replaced by `GameMode`
  (`defineMode`) and `chesschemy/modes`; standard chess is `standardMode`. Games
  advance only through `applyAction`. Saves store the mode id and version.
- Breaking: `GameState.standard` is now `GameState.data`; `turn.fullMove` is
  `turn.number`.
- Breaking: `deserializeGame(save, { modes })` is replaced by
  `deserializeGame(save, { library })`, where `library` is a `ModeLibrary`. Standard
  chess is always known. Loading a save fails with a clear error when the saved
  mode id and version are not in the library, or when the fingerprint of the
  registered mode differs from the one the game was played with.

### Fixed

- Actions from `getLegalActions` and `PlayerView.legalActions` no longer carry move
  generator fields, so a client can send one straight back to `submitAction`.
- `deserializeMatch` reports a damaged clock or result as a `ValidationError`.
- CommonJS consumers now receive CommonJS type declarations (`.d.cts`).

### Added

- Variants (`chesschemy/variants`): Chess960, King of the Hill, Three-check, Atomic,
  Horde, Antichess, Racing Kings, Crazyhouse and Fog of War. See `docs/variants.md`.
- Web support: `submitAction` and `parseAction` (`chesschemy/server`),
  `getPlayerView` and animation events (`chesschemy/views`), matches with clocks,
  resignation and draw offers (`chesschemy/match`), and a browser build
  (`chesschemy/browser`). See `docs/web.md`.
- Showcase modes in `examples/modes`: Frost Court, Shuffled Hill, Chasm Crown and
  Ember Siege, and a guide to writing modes (`docs/custom-modes.md`).
- A snapshot test that freezes the public API.
- Seeded randomness: `createGame({ seed })`, `drawGameRandomInteger`,
  `createRandomState`, `drawRandomInteger`, `shuffleRandomly` and
  `createRandomGenerator`. The sequence is stored in `GameState.random`, so saves
  and replays repeat it. `GameMode.setup` now receives `{ random }` for random
  starting positions.
- Indexed lookups by square, piece id and owner, and for blocked squares.
- Benchmarks with time budgets (`npm run bench`), run in CI.
- PGN for standard chess: `formatPgn(timeline, { tags })` writes the moves played so
  far with the seven tag roster, `Result`, and `SetUp`/`FEN` for games that began
  from another position, wrapped at 80 columns. `parsePgn(text)` reads every game in
  a text (comments, variations, `$n` glyphs and `!?` marks are skipped), and
  `createTimelineFromPgn(pgn)` plays one game into a `GameTimeline`. `formatPgnResult`
  maps a `GameResult` to `1-0`, `0-1`, `1/2-1/2` or `*`. See `docs/public-api.md`.
- Replay and undo (`chesschemy/replay`): `replayActions` and `replayStates` apply an
  action list to a start state and name the action that fails. `GameTimeline` is an
  immutable game you can step through with `recordAction`, `undoAction`,
  `redoAction` and `jumpToAction`; recording after an undo starts a new line.
  `createGameRecord` and `loadGameRecord` store the starting position (with mode id,
  version and fingerprint) plus every action as JSON, so games that began from a FEN
  or a custom setup replay too. See `docs/public-api.md`.
- Versioned content: `ModeLibrary` (`chesschemy/modes`) keeps every published
  version of a mode and rejects registering the same id and version twice;
  `getModeFingerprint` (`chesschemy/content`) hashes a definition with stable key
  order; JSON modes carry it as `GameMode.fingerprint`; saves record it and
  `deserializeGame` checks it. `migrateModeDefinition` and `modeMigrations`
  upgrade definitions written in an older `schemaVersion` before validation (there
  is only format 1 so far). `SerializedGame.mode` is `{ id, version, fingerprint? }`;
  saves without a fingerprint still load. See `docs/json-modes.md`.
- JSON modes (`chesschemy/content`): `validateModeDefinition`, `parseModeDefinition`,
  `createModeFromDefinition`, `modeVocabulary`, `modeLimits`, and
  `schema/mode-definition.schema.json`. Definitions are plain data under fixed
  limits; no player code runs. See `docs/json-modes.md`.
- Creator kit building blocks: `slider` `maxSteps`, conditions (`allOf`, `anyOf`,
  `negate`, `hasSourceStatus`, `hasResource`, `isTurnOf`, `matchesEventPiece`),
  `createActiveAbility`, `createTriggeredAbility`, `createCapturePrevention`,
  `getEventPiece`, `getEventSquare` and `createStatus`.
- Optional kings, blocked board squares, multiple actions per turn, turn resources,
  reaction windows, trigger `priority` with a fixed resolution order, and a chain
  depth limit (`ChainDepthError`).
- Objectives: checkmate, stalemate, royal captured, elimination, reach a square,
  fifty-move rule and threefold repetition.
- Perft tests against published reference counts, regression tests for the bugs
  found in 0.7 (`test/regressions.test.ts`), and three non-chess test modes.

## 0.7.1 - 2026-06-01

### Added

- Added optional `rank` metadata to custom piece definitions for variant setup
  UIs and app-level placement validation. Supported values are `'backRank'`,
  `'frontRank'`, or a positive integer.

### Changed

- Game-state validation now rejects malformed piece definition `rank` metadata
  while keeping placement enforcement in application code.

## 0.7.0 - 2026-05-29

### Changed

- Breaking: the package root now exposes the simple public API first. Verbose
  helpers such as `createGame`, `makeMove`, `validateMove`, `getPieceAt`,
  `legalMoves`, `serializeFen`, `deserializeFen`, `serializeGameState`,
  `deserializeGameState`, and `isKingInCheck` are no longer exported from the
  root entry point. Use the new concise helpers from `chesschemy`, or import
  advanced helpers from their documented subpaths.
- Simplified package subpath exports to a single pattern while preserving the
  documented `chesschemy/<domain>` import paths.
- Stopped emitting source maps in package builds to keep the npm tarball
  smaller and easier to inspect.
- Reworked the README into a shorter npm-facing overview with focused quick
  start, variant, import-path, and guide sections.
- Added square-notation helpers and square-based move APIs for simpler
  application code: `parseSquare`, `formatSquare`, `toCoordinate`,
  `validateMoveFromSquare`, and `makeMoveFromSquare`.
- Added concise aliases for common app code: `move`, `validate`, `pieceAt`, and
  `legalMoves`.
- Added `Game()` as a concise alias for `createGame()`.
- Added one-string move support for SAN such as `Nf3` and coordinate notation
  such as `e2e4`, plus `formatSan` and `moveSan`.
- Added `moves(state, square)` for simple legal destination output like
  `['e3', 'e4']`.
- Added concise serialization aliases: `fen`, `fromFen`, `save`, and `load`.
- Added `isCheck(state, playerId?)` as a concise alias for check detection.
- Added `turn(state)` and `result(state)` for simple game-loop status reads.
- Split the API docs into a concise `docs/public-api.md` Simple API page and a
  full `docs/advanced-api.md` Advanced API guide.

### Docs

- Refined README, getting-started, architecture, security, abilities, and
  example docs to present the simple API first and keep verbose helpers in the
  Advanced API guide.

## 0.6.1 - 2026-05-28

### Docs

- Refreshed the README opening section with a stronger package introduction,
  larger npm/GitHub badges, quick navigation links, and a visible collaboration
  message for stars, issues, examples, docs, and focused pull requests.
- Split the combined custom pieces and abilities guide into focused
  `docs/custom-pieces.md` and `docs/abilities.md` guides.
- Reworked the getting-started guide as `docs/getting-started.md`, including
  updated standard-game flow, save/restore guidance, and integration notes for
  rendering or networking.
- Added `docs/public-api.md`, `docs/collaboration.md`, and `docs/security.md`
  to clarify supported exports, contribution expectations, and trust boundaries.
- Expanded the architecture guide with an engine-flow section and diagram, module
  boundaries, determinism guidance, and public API compatibility notes.
- Updated the release guide with a documentation checklist for public API,
  behavior, examples, security, and changelog review.
- Updated runnable examples to use class-based `BasePiece` definitions and
  documented public package subpath imports.

## 0.6.0 - 2026-05-27

### Added

- Added package subpath exports for public domain APIs, including `chesschemy/abilities`, `chesschemy/core`, `chesschemy/effects`, `chesschemy/events`, `chesschemy/movement`, `chesschemy/pieces`, `chesschemy/presets`, `chesschemy/queries`, `chesschemy/rules`, `chesschemy/serialization`, `chesschemy/statuses`, and `chesschemy/validation`.

### Docs

- Updated focused ability, effect, status, piece, and movement examples to prefer domain imports while keeping root `chesschemy` imports documented for broad workflows.

## 0.5.0 - 2026-05-27

### Changed

- Hid internal engine helpers from the public package root, including low-level move application, triggered ability resolution, pseudo-legal move generation, castling state helpers, and movement board utilities. Use `makeMove`, `validateMove`, `generateLegalMoves`, and public query helpers for package-level integration.
- Kings are now immune to built-in effect helpers and statuses. Built-in effects leave kings unchanged, and game-state validation rejects persisted statuses on kings.
- Game-state validation now enforces the current two-player king-based contract, including one king per player, non-adjacent kings, one-sided check positions, and castling rights that match the current players.
- Legal move generation no longer returns king-capture moves; kings remain attackable for check detection.
- Active and triggered abilities now reject effects that leave their source player's king in check unless the ability sets `allowsSelfCheck: true`.

### Added

- Added the `AbilityDefinition.allowsSelfCheck` option for variants that intentionally allow abilities to violate chess self-check legality.
- Added a coverage script backed by `@vitest/coverage-v8`.

### Docs

- Documented the two-player king-based rules boundary, king immunity behavior, ability self-check legality, and JSON runtime state/status metadata in the README and custom pieces and abilities guide.

## 0.4.1

- Fixed package repository, homepage, issue, and README badge links after the GitHub account rename.

## 0.4.0

- Added standard chess FEN import/export helpers.
- Added custom piece and ability guide.
- Added passive capture-rule hooks for shield and protection mechanics.
- Added runnable Teleporter, Freeze Tower, Vanish Assassin, and Guardian Shield examples.
- Added insufficient-material draw detection.
- Hardened game-state validation for duplicate IDs, unknown definitions, turn metadata, and ability metadata.

## 0.3.0

- Added custom piece definition support with declarative and class-based movement.
- Added active and triggered ability execution.
- Added generic effect primitives for state updates, statuses, cooldowns, removal, and teleporting.
- Added JSON-friendly status helpers with finite duration ticking.
- Added custom variant game creation with `createVariantGame`.
- Hardened serialization validation and custom definition reattachment on restore.

## 0.2.0

- Added standard chess legal move filtering.
- Added castling, en passant, and promotion handling.
- Added checkmate and stalemate outcome helpers.
- Added public `validateMove` and `makeMove` APIs.
- Added board query helpers for UI and game-flow integration.
- Added getting-started documentation and a basic game example.

## 0.1.0

- Initial package scaffold and standard board foundation.
