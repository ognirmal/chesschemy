# Chesschemy 1.0 Core Design

Status: **approved**. Phase 2 code follows the delivery steps in section 11.
Scope: the first checkpoint of Phase 2 in `PLAN.md`.

## 1. Problem

Standard chess is hard-wired into the 0.7 core. These are the places where it
shows:

- `'king'`, `'pawn'` and `'rook'` type ids are compared by name in attack
  detection, castling, validation, statuses and effects.
- `GameState.standard` (castling rights, en passant) is a chess-only field on the
  generic state.
- The only actions are `move` and `ability`. The turn always passes to the other
  player after one action.
- Results come from one function, `getGameOutcome`, that knows checkmate,
  stalemate and insufficient material only.
- Players are `white` and `black` in several helpers.

The result is the Phase 1 bug list: every bug there lives in a place where chess
rules are mixed into generic code. The rewrite separates the two.

## 2. Goals and non-goals

Goals:

- One small generic engine. Standard chess, variants and user modes all run on it
  through the same public API.
- The king is optional. Boards can be larger and can have holes.
- A turn can hold several actions, spend resources, and open a window for the
  other player to react.
- Triggers resolve in a fixed, documented order with a depth limit.
- Everything stays immutable, deterministic and JSON-serializable.

Non-goals for 1.0: more than two players, hex or 3D boards, an AI, networking.
Hidden information is Phase 6, but nothing here may block it.

## 3. Concepts

```txt
Mode      the rules of a game: board, piece types, setup, actions, turn
          policy, objectives. Code (TypeScript) or data (JSON, Phase 3).
State     an immutable snapshot of one game played under a mode.
Action    one thing a player chooses: move, use ability, drop, pass, react...
Event     a fact the engine publishes after something happened.
Trigger   an ability that reacts to an event.
Objective a rule that can end the game: win, draw or loss.
```

### 3.1 Mode

```ts
interface GameMode {
  readonly id: string;
  readonly version: string; // part of every saved game, see section 8
  readonly board: BoardSpec;
  readonly players: readonly [PlayerId, PlayerId];
  readonly pieceTypes: readonly PieceType[];
  readonly actions: readonly ActionType[]; // section 4
  readonly turn: TurnPolicy; // section 5
  readonly objectives: readonly Objective[]; // section 6
  readonly rules?: ModeRules; // legality filter, attack rules, tick rules
  createInitialState(options?): GameState;
}
```

A mode is a value, not a class. It is looked up by `id` and `version` when a saved
game is loaded, so a saved game never contains code.

### 3.2 Board

```ts
interface BoardSpec {
  readonly files: number;
  readonly ranks: number;
  readonly blocked?: readonly Coordinate[]; // holes: no piece, no passing through
}
```

Rectangular boards with optional holes cover every Phase 5 variant. Other
topologies are out of scope. `isPlayableSquare(board, coordinate)` replaces
`isCoordinateInsideBoard` in all movement code, so holes work everywhere.

### 3.3 Pieces

`PieceType` keeps `movements`, `abilities` and `setupRank`, and gains two things:

- `royal?: boolean`. Core code never checks `typeId === 'king'` again. A piece
  type is royal because the mode says so. A mode with no royal type has no check,
  no checkmate and no stalemate-by-check.
- `tags?: readonly string[]`. Free labels for rules and abilities ("immune",
  "structure"). Replaces the hard-coded "kings are immune to statuses" rule: the
  standard mode gives the king `tags: ['immune']`.

Standard piece types stop being special. They are ordinary `PieceType`s exported
by the standard mode, and standard movement is built from the same movement
primitives custom pieces use. Attack detection uses the movement system for every
piece instead of a switch on type ids. This is what fixes "frozen standard pieces
still give check": there is no second code path to forget the frozen status in.

### 3.4 State

```ts
interface GameState {
  readonly mode: { id: string; version: string };
  readonly board: BoardSpec;
  readonly pieces: readonly Piece[];
  readonly turn: TurnState; // section 5
  readonly data: Readonly<Record<string, unknown>>; // JSON, owned by the mode
  readonly history: readonly Action[];
  readonly positions: Readonly<Record<string, number>>; // repetition counts
  readonly result: GameResult;
}
```

- `data` replaces `standard`. The standard mode keeps `castlingRights` and
  `enPassantTarget` there. Core never reads it.
- `positions` maps a position key to how often it occurred. The key comes from
  the mode (`mode.rules.getPositionKey`, default: pieces, statuses, active
  player, `data`). This is what makes threefold repetition possible without
  replaying history.
- `pieceTypes` leaves the state. They come from the mode, so a saved game stays
  small and cannot carry code.

## 4. Actions

An action is plain JSON: `{ kind: string, actor: PieceId | PlayerId, ... }`.
Each kind is defined by an `ActionType`:

```ts
interface ActionType<TAction extends Action = Action> {
  readonly kind: string;
  generate(state: GameState, context: ActionContext): readonly TAction[];
  validate(state: GameState, action: TAction): ValidationResult;
  apply(state: GameState, action: TAction): Resolution; // new state + events
  readonly cost?: Readonly<Record<string, number>>; // resources, section 5
}
```

- `generate` lists the legal actions of this kind for the active player. It is the
  one source for "what can I do", so UIs and AIs share it.
- Built-in kinds: `move`, `ability`, `pass`. Modes add their own (`drop` for
  Crazyhouse, `summon` for Spellduel). Castling, en passant and promotion are
  `move` actions with extra fields, owned by the standard mode.
- `getLegalActions(state)` is the union of all kinds. `makeMove` and
  `activateAbility` stay as thin helpers over `applyAction`.
- Legality is a mode filter applied after generation: "the actor's side may not
  end with a royal piece attacked". Standard chess turns it on. Modes without
  royal pieces leave it off.

### 4.1 Statuses and abilities

The Phase 1 decision becomes a core rule, not a per-ability check:

- `frozen` stops the piece from being the actor of `move` and `ability` actions.
  It does not stop passive or triggered abilities, and a frozen piece does not
  attack, so it gives no check and cannot take part in castling.
- `cooldown:<abilityId>` blocks that ability (active and triggered).
- Pieces tagged `immune` cannot receive statuses or effects.

## 5. Turns, resources and reactions

```ts
interface TurnState {
  readonly activePlayer: PlayerId;
  readonly number: number; // replaces fullMove
  readonly actionsTaken: number;
  readonly halfMoveClock: number;
  readonly resources: Readonly<Record<string, number>>;
  readonly awaiting?: Reaction; // section 5.2
}

interface TurnPolicy {
  startTurn(state: GameState): GameState; // refill resources
  afterAction(state: GameState, action: Action): 'continue' | 'end';
}
```

### 5.1 Multiple actions and resources

- A mode declares per-turn resources (`{ actionPoints: 3 }`). An action type may
  declare a `cost`. An action the active player cannot pay for is not generated
  and not valid.
- After every action `afterAction` decides whether the turn continues. Standard
  chess: always `end`. Spellduel: `end` when no action point is left or the player
  passes.
- Status ticking happens at `turn:ended`, exactly as in 0.7.

### 5.2 Reactions

A trigger or action may open a reaction window:

```ts
interface Reaction {
  readonly player: PlayerId; // who must answer
  readonly actionKinds: readonly string[]; // what they may do, includes 'pass'
  readonly reason: string;
}
```

While `awaiting` is set, only that player may act, only with those kinds. When the
reaction is resolved (or passed) the engine returns to what it was doing: the
interrupted turn continues. Windows do not nest in 1.0: opening a window while
one is open is an error. That keeps `getLegalActions` and replay simple.

## 6. Objectives and draws

```ts
interface Objective {
  readonly id: string;
  check(state: GameState): GameResult | undefined;
}
```

After every resolved action the engine runs the mode's objectives **in listed
order; the first one that returns a result wins**. Built-in objectives, all
generic and reusable:

| Objective              | Result                                      |
| ---------------------- | ------------------------------------------- |
| `checkmate`            | needs a royal piece; no legal move, check   |
| `stalemate`            | no legal move, not in check                 |
| `royalCaptured`        | a royal piece is gone (kingless variants)   |
| `eliminated`           | a player has no pieces left                 |
| `reachSquare(squares)` | a piece reaches a square (King of the Hill) |
| `fiftyMoveRule`        | `halfMoveClock >= 100`                      |
| `threefoldRepetition`  | a position key count reaches 3              |
| `insufficientMaterial` | standard mode only, lives in that mode      |

Because objectives run on every state, including one built by `parseFen`, this
fixes "position parsed from FEN does not compute checkmate/stalemate". FEN
formatting no longer requires an active game, which fixes "FEN cannot be
formatted after a game ends".

Draw handling: fifty-move and threefold are **automatic** by default. A mode can
set them to `'claim'` or `'off'`. Claims need a player-facing action and arrive
with draw offers in Phase 6.

## 7. Resolution pipeline

Every action goes through the same steps. State is immutable, so a failure at any
step discards everything: actions are atomic.

```txt
1. validate      the action is legal for the active player (or awaiting player)
2. apply         ActionType.apply returns the new state and its events
3. triggers      drain the event queue (below)
4. turn          pay costs, ask afterAction; on 'end' emit turn:ended, tick
                 statuses, switch player, startTurn
5. objectives    run in order; set result; update position counts
```

### 7.1 Trigger order and chain limit

Triggers are processed **first in, first out**, one event at a time:

1. Take the next event from the queue.
2. Collect every triggered ability whose `shouldTrigger` is true for it.
3. Sort them by `priority` (lower first, default 0), then by the owner (the
   active player first), then by board order (rank, then file), then piece id,
   then ability id.
4. Resolve them one by one. Each trigger sees the state left by the previous one;
   `shouldTrigger` is re-checked just before it runs. Events produced by a trigger
   go to the **back** of the queue with depth + 1.

The chain depth limit is 16 by default (a mode can lower it, never above 64).
When an event would exceed it, the whole action is rejected with a
`ChainDepthError` naming the abilities in the chain. A depth error is a mode bug,
not a game outcome, so it throws instead of ending the game.

## 8. Saving and versions

- `SERIALIZATION_VERSION` becomes 3. Saves contain `mode.id`, `mode.version`,
  state, and history. No piece types, no functions.
- Loading a game looks the mode up in a registry the caller passes in. An unknown
  or incompatible mode version is a clear `ValidationError`. Phase 3 adds
  versioned content so old replays keep working.
- `validateGameState(state, mode)` checks board, pieces, turn, resources, `data`
  against the mode. Chess-only checks (castling rights need a king and rook on
  their squares, en passant needs a pawn that just moved on the right rank, side
  to move) move into the standard mode's validator. This fixes "impossible en
  passant and castling rights are accepted".

## 9. Standard chess as an ordinary mode

`standardMode` is built only from public pieces of the API:

- Piece types: king (`royal`, `immune`), queen, rook, bishop, knight, pawn.
- Actions: `move` with castling, en passant and promotion as extra fields on the
  action, generated by standard-mode code through the generic `ActionType`.
- `data`: `castlingRights`, `enPassantTarget`.
- Objectives: `checkmate`, `stalemate`, `insufficientMaterial`, `fiftyMoveRule`,
  `threefoldRepetition`.
- Notation: SAN, coordinate input and FEN live in the standard mode, not the core.
  SAN disambiguation is rewritten: file if no other candidate shares the file,
  else rank if no other candidate shares the rank, else the full square. This
  fixes "SAN disambiguation is ambiguous with three like pieces".

The perft suite from Phase 1 is the guard: it must pass unchanged on the
rewritten mode after every step.

## 10. Three test modes built alongside

They are written as real modes in `test/modes/`, each when the feature it needs
lands. They exist to stop the core from quietly depending on chess.

| Mode           | What it stresses                                                                              |
| -------------- | --------------------------------------------------------------------------------------------- |
| Standard chess | royal pieces, check, special moves, draws, notation, perft                                    |
| Frontier       | 10x10 board with holes, no royal piece, `eliminated` and `reachSquare`                        |
| Spellduel      | 3 action points, mana, `summon` action, reaction window, trigger chains up to the depth limit |

A feature is not done until at least one non-chess mode uses it.

## 11. Delivery in small steps

Each step leaves typecheck, lint, format, tests, perft and build green. After each
step, `it.fails` tests (now `test/regressions.test.ts`) that the step fixes are
switched to `it`.

1. `royal` and `tags` on `PieceType`; replace every `'king'` check. Add board holes.
2. `GameMode` value, `data` replaces `standard`, `pieceTypes` move to the mode.
   Serialization version 3. Standard behavior wrapped, not yet rewritten.
3. `ActionType` registry. `move` and `ability` become action kinds, and
   `applyAction` / `getLegalActions` appear. Frontier mode added.
4. Resolution pipeline: ordered triggers, queue, depth limit.
5. Objectives, position counts, draw rules. Fixes the FEN, draw and checkmate
   bugs.
6. Attack detection through the movement system. Fixes the frozen-piece bugs.
7. Turn policy and resources. Spellduel mode added.
8. Reaction windows.
9. Standard mode extracted fully: validator, notation, SAN fix, castling and
   en passant checks. Remove the leftover hard-coded paths.

## 12. Decisions that need your approval

1. **Automatic draws.** Fifty-move and threefold repetition end the game
   automatically by default (`'claim'` and `'off'` are mode options). The Phase 1
   tests assume this.
2. **Chain depth overflow throws** and rejects the whole action. It does not end
   the game.
3. **No nested reaction windows** in 1.0.
4. **Breaking save format** (version 3, no `pieceTypes`, no code in saves). Allowed
   by the plan's decisions.
5. **Rectangular boards with holes only.** No hex or 3D.
6. **Two players only**, but the player ids are data, not `white` and `black`.
7. **Trigger sort order** in section 7.1, in particular "active player first".
8. **Frozen and cooldown semantics** as enforced in Phase 1 become core rules
   (section 4.1).

# Part 2: Creator kit (Phase 3)

Status: **proposed**. Scope: the three Phase 3 checkpoints in `PLAN.md`. Part 1
(sections 1 to 12) is the approved core. This part builds on it and changes none of
its rules.

## 13. Goals and trust model

A creator describes a mode as **data**. A server loads that data from strangers
and runs the game. Three rules follow, and every later section serves them:

1. **No player code runs, ever.** A mode definition is JSON. It names blocks from a
   fixed vocabulary and gives them numbers, ids and squares. There are no
   expressions, no scripts, no formulas, no regular expressions, and no way to
   reach a function. The validator rejects anything it does not know.
2. **Bounded work.** Every list, number, string and nesting level has a limit.
   A valid definition cannot make the engine loop forever or allocate without bound.
   Triggers keep the chain depth limit of section 7.1.
3. **A published version never changes.** A saved game names the exact mode
   version it was played under, and the engine can prove it loaded that content.

Non-goals for 1.0: inheritance between definitions (`extends`), user-defined action
kinds, conditions on arbitrary state, standard chess special rules (castling, en
passant) in JSON, and a visual editor. Developers who need more write a TypeScript
mode with the same blocks (section 14).

## 14. Building blocks

A block is a small, typed, reusable piece of a rule. TypeScript authors compose
blocks directly. The JSON compiler (section 15) maps each JSON object to exactly one
block, so **data modes and code modes share one implementation**. A block that the
compiler needs is a block that developers get.

| Kind      | Blocks (TypeScript)                                                                                                                    | JSON `type`                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Movement  | `stepper`, `slider` (gains `maxSteps`), `leaper`, `createPawnType`                                                                     | `stepper`, `slider`, `leaper`, `pawn`                                           |
| Condition | `allOf`, `anyOf`, `negate`, `hasSourceStatus`, `hasResource`, `isTurnOf`, `matchesEventPiece`                                          | `all`, `any`, `not`, `source-has-status`, `has-resource`, `turn`, `event-piece` |
| Ability   | `createActiveAbility`, `createTriggeredAbility`, `createCapturePrevention`                                                             | `active`, `triggered`, `passive` with `preventsCapture`                         |
| Target    | `getEventSquare` (from `source`, `event-piece`, `event-capturer`, `event-from`, `event-to`, `event-at`)                                | `targetFrom`                                                                    |
| Effect    | the existing effect functions: `teleportSourceToTarget`, `removeSource`, `addTargetStatus`, `openReaction`, `changeResource` and so on | the same names in kebab-case                                                    |
| Status    | `createStatus(id, { duration, data })`, plus the existing status helpers                                                               | `{ "id": "frozen", "duration": 1 }` inside effects                              |

Rules for blocks:

- A condition is a pure function `(context: AbilityContext) => boolean`. It cannot
  change state. Combinators nest at most 4 levels deep in JSON.
- A block never reads `data` it does not own, never uses randomness and never
  reads the clock. Same state in, same answer out.
- Existing names stay. New names follow the naming rules: `create` for builders,
  `is`/`has`/`can` for booleans, kebab-case for files and for JSON `type` values.
- Statuses stay data on a piece (`state.statuses`). `frozen`, `cooldown:<id>` and
  the `immune` tag keep the meaning of section 4.1. A creator may use any other
  status id as a plain marker that conditions can test.

## 15. JSON mode definition

### 15.1 Shape

```jsonc
{
  "schemaVersion": 1,
  "id": "spellduel",
  "version": "1.2.0",
  "displayName": "Spellduel",
  "board": { "files": 8, "ranks": 8, "blocked": ["d4", "e5"] },
  "players": ["white", "black"], // optional, default shown
  "pieceTypes": [
    {
      "id": "mage",
      "displayName": "Mage",
      "royal": true,
      "tags": ["caster"],
      "movements": [{ "type": "stepper", "directions": "all" }],
      "abilities": [
        {
          "id": "freeze",
          "kind": "active",
          "displayName": "Freeze",
          "cost": { "mana": 2 },
          "target": { "range": 4, "occupancy": "enemy" },
          "effects": [{ "type": "add-target-status", "status": { "id": "frozen", "duration": 1 } }],
        },
      ],
    },
  ],
  "setup": {
    "pieces": [{ "type": "mage", "owner": "white", "at": "a1" }],
    "activePlayer": "white",
  },
  "turn": { "resources": { "mana": 3 } },
  "objectives": [{ "type": "royal-captured" }],
  "chainDepthLimit": 8,
}
```

Squares are algebraic strings (`"a1"`). Piece ids in `setup` are optional and
default to `<owner>-<type>-<n>`, numbered in listed order. The state data field
`setup.data` is optional JSON.

### 15.2 Vocabulary

- **Movements**: `slider` and `stepper` take `directions` (`"orthogonal"`,
  `"diagonal"`, `"all"` or a list of `[file, rank]` offsets); `slider` also takes
  `maxSteps`. `leaper` takes `pattern: "knight"` or `offsets`. `pawn` takes
  `promotesTo` and `doubleStepRanks`, and must be the only movement of its piece
  type.
- **Abilities**: `active` (the player uses it), `triggered` (reacts to the event
  named in `on`), `passive` (only `preventsCapture`). Common fields: `id`,
  `displayName`, `cost`, `priority`, `consumesTurn`, `allowsSelfCheck`, `target`
  (`required`, `range`, `distance`, `includeSelf`, `occupancy`), `when` (list of
  conditions, all must hold) and `effects`. Triggered abilities add `on` and
  `targetFrom`.
- **Events** for `on`: `action:accepted`, `ability:used`, `piece:moved`,
  `piece:captured`, `piece:added`, `piece:removed`, `status:added`, `turn:ended`.
- **Conditions**: `source-has-status`, `has-resource`, `turn`
  (`own` or `enemy`), `event-piece` (`role`: `subject` or `capturer`; optional
  `owner`, `types`, `isSource`), `all`, `any`, `not`.
- **Passive**: `preventsCapture: { of: "self" | "allies", within?: n, by?: [typeIds] }`
  stops captures of the source itself, or of allies within `within` squares
  (Chebyshev distance, default 1) of the source.
- **Effects**: `teleport-source-to-target`, `remove-source`, `remove-target-piece`,
  `update-source-state`, `update-target-piece-state` (both take `patch`),
  `add-source-status`, `add-target-status` (take `status`),
  `remove-source-status`, `remove-target-status` (take `status` as an id),
  `set-source-ability-cooldown` (`ability`, `duration`), `open-reaction`
  (`actionKinds`, `reason`), `change-resource` (`resource`, `amount`).
- **Turn**: `resources`, `allowPass`, `actionCosts` (action kind to cost) and
  `endsWhenEmpty` (a resource name: the turn ends when it reaches 0). Without
  `endsWhenEmpty` one action ends the turn, as in standard chess.
- **Objectives**: `checkmate`, `stalemate`, `royal-captured`, `eliminated`,
  `fifty-move-rule`, `threefold-repetition`, `reach-square` (`squares`).

### 15.3 Validation

`validateModeDefinition(input: unknown)` never throws. It returns
`{ valid: true, definition }` or `{ valid: false, issues }`, where each issue is
`{ path, message }` (for example `pieceTypes[2].abilities[0].effects[1].type`). It
reports **all** issues it finds, so a creator UI can show them at once.
`parseModeDefinition(text)` parses JSON text, then validates, and throws a
`ValidationError` that lists the issues.

Structure checks:

- **Closed vocabulary.** Unknown `type`, unknown key at any level, wrong type and
  missing required key are issues. Nothing is ignored silently.
- **Safe keys.** Object keys `__proto__`, `constructor` and `prototype` are
  rejected anywhere, including inside `patch` and `setup.data`. Plain objects only.
- **Ids.** Piece type, ability and status ids match `^[a-z][a-z0-9-]*$` (statuses
  and resources also allow `:` and `_`), at most 48 characters. Ids are unique in
  their scope.
- **Versions.** `version` is `MAJOR.MINOR.PATCH` with plain integers.

Reference checks (the part a JSON schema file cannot express):

- Every `setup` piece uses a known type and owner, a square inside the board that
  is not blocked, and no two pieces share a square.
- `promotesTo`, `types`, `by` and cooldown `ability` name things that exist.
- Costs, `change-resource`, `has-resource`, `actionCosts` and `endsWhenEmpty` name
  declared `turn.resources`.
- An effect that needs a target square (`teleport-source-to-target`,
  `remove-target-piece`, `update-target-piece-state`, `add-target-status`,
  `remove-target-status`) is allowed only in an active ability with a required
  target, or in a triggered ability with `targetFrom`.
- `event-piece` conditions are allowed only in triggered abilities, and only for
  events that carry that piece.

Limits (exported as `modeLimits`, one place to tune):

| Limit                                       | Value                            |
| ------------------------------------------- | -------------------------------- |
| JSON text accepted by `parseModeDefinition` | 256 KB                           |
| Board files and ranks                       | 1 to 26 each, 400 squares        |
| Blocked squares, setup pieces               | 400 each                         |
| Piece types                                 | 64                               |
| Movements, abilities per piece type         | 8 each                           |
| Effects per ability, conditions per list    | 8 each                           |
| Direction or offset lists                   | 16 and 32 entries, `\|n\| <= 25` |
| `maxSteps`                                  | 1 to 26                          |
| Resources, resource value, cost             | 8 names, 0 to 99                 |
| Strings (names, reasons)                    | 120 characters                   |
| `patch` and `setup.data`                    | depth 4, 32 keys, 2 KB text      |
| `chainDepthLimit`                           | 1 to 64                          |

### 15.4 Compilation

A triggered ability whose target does not fit its target rules does not trigger,
instead of failing the whole action. `actionCosts` accepts only `move` and `pass`,
because an ability carries its own `cost`.

`createModeFromDefinition(definition)` validates again (a definition object can be
built in code, not only parsed) and returns a frozen `GameMode`. Compiled modes
hold closures over validated values only: no `eval`, no `Function`, no dynamic
import, no property lookup by creator-chosen key without an own-property check.
Compilation is pure and deterministic, so the same definition always gives the
same mode and the same fingerprint (section 16).

### 15.5 Published JSON Schema

`schema/mode-definition.schema.json` (JSON Schema, draft 2020-12) describes the
structure, ids and limits for editors and for clients that want early feedback. It
is **advisory**: the engine's validator is the authority, because only code can
check the reference rules. `modeVocabulary` exports the names the validator knows,
and a test keeps the schema's lists equal to it.

## 16. Versioned content

Two version numbers, two jobs:

- `schemaVersion` (integer) is the **format** of the JSON. When the format changes,
  the engine ships a migration `n -> n+1`. `migrateModeDefinition(input)` applies
  the chain in memory, never changes its input, and returns the current format.
  A `schemaVersion` that is newer than the engine knows, malformed (not a positive
  whole number) or missing a migration step throws a `ValidationError`;
  `validateModeDefinition` runs the migration first and reports that error as an
  issue at `schemaVersion`. Input without a `schemaVersion` passes through, and the
  validator reports the missing field. `modeMigrations` is empty because format 1
  is the first, so the first migration arrives with the first format change; the
  machinery and its tests exist now (tests pass their own migrations through the
  `currentVersion` and `migrations` options).
- `version` (semver) is the **content** of one mode. A `(id, version)` pair is
  **immutable once published**: fix a rule by publishing a new version. The engine
  never edits or upgrades the rules of a running or saved game.

**Fingerprint.** `getModeFingerprint(definition)` hashes the migrated definition
with stable key order (FNV-1a, 64 bit, 16 hex characters). A definition in an
older format therefore hashes like its migrated form. It throws a `ValidationError`
for an invalid definition. It is an integrity check, not a security feature.
`createModeFromDefinition` stores it on the mode (`GameMode.fingerprint`). Code
modes have none.

**Saves.** `SerializedGame.mode` becomes `{ id, version, fingerprint? }`. The
serialization version stays 3: older saves without a fingerprint still load, and
only fingerprinted modes are checked. Loading a save whose fingerprint differs from
the registered mode fails with a message that names both, so a silently edited
definition can never replay a game wrongly.

**Library.** `ModeLibrary` is the registry a server passes to `deserializeGame`:

```ts
const library = new ModeLibrary([standardMode, spellduelV1, spellduelV2]);
library.get('spellduel', '1.0.0'); // exact version, or undefined
library.getLatest('spellduel'); // highest version
library.listVersions('spellduel'); // lowest first
```

Versions are ordered by comparing their numeric parts, so `1.10.0` is after
`1.9.0`; pre-release tags are not ranked. Unknown ids and versions give `undefined`
or an empty list. Registering the same `(id, version)` twice is an error. Old versions stay
registered as long as saved games need them. `deserializeGame(save, { library })`
replaces the 0.x `modes` option; standard chess is always known.

**Replays.** A save keeps its action `history`. Because the mode version is exact
and the engine is deterministic, creating a game from the saved mode and applying
the history again reproduces the saved state. Phase 3 pins this in
`test/serialization/versioned-replay.test.ts`: it plays spellduel 1.0.0, registers
1.0.0 and 2.0.0, loads the save as 1.0.0, replays the history to the same state and
checks that different content under the same id and version fails to load. The
replay and undo API itself is Phase 4.

## 17. Delivery in small steps

Each step leaves typecheck, lint, format, tests, perft and build green.

1. **Building blocks** (checkpoint 1). `slider.maxSteps`, conditions, ability and
   trigger builders, event targets, `createStatus`. Tested alone and in a
   non-chess mode. Exports and docs.
2. **JSON definition** (checkpoint 2). Types, limits, validator, compiler,
   schema file, `chesschemy/content` subpath. Security tests with hostile input.
3. **Versions** (checkpoint 3). `ModeLibrary`, fingerprint, migrations, save
   check, replay test, `modes` option replaced by `library`. Docs, README and
   changelog describe the breaking change.

## 18. Decisions that need your approval

1. **Declarative only.** No expression language for conditions, even a tiny one.
   A new condition is a new block, added by the engine team.
2. **`pawn` is a movement block** with fixed behavior; en passant and castling stay
   TypeScript-only in 1.0.
3. **Squares as strings** in JSON, offsets as `[file, rank]` pairs.
4. **No `extends`** between definitions in 1.0.
5. **Schema file is advisory;** the validator is the authority.
6. **`ModeLibrary.register` rejects duplicates** instead of replacing, so a
   published version cannot be swapped by accident.
7. **`deserializeGame` option `modes` is replaced by `library`** (breaking, allowed
   by the plan).
8. **Limits** in section 15.3 are starting values. They are constants in one file.
9. **A fingerprint is checked only when the save has one.** Code modes have none and
   older saves without one still load, so the serialization version stays 3.
