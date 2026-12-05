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
