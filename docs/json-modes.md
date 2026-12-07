# JSON Modes

A JSON mode describes a game as plain data: board, pieces, movement, abilities,
turn rules and objectives. A server can load definitions from players because **no
player code ever runs**. The definition only names building blocks and gives them
numbers, ids and squares. Anything the engine does not know is rejected.

```ts
import { createGame } from 'chesschemy';
import { createModeFromDefinition, parseModeDefinition } from 'chesschemy/content';

const definition = parseModeDefinition(text); // throws a ValidationError that lists every issue
const mode = createModeFromDefinition(definition);
const game = createGame({ mode });
```

Use `validateModeDefinition(input)` when you want the issues as data instead of an
exception. It never throws and returns `{ valid: true, definition }` or
`{ valid: false, issues }`, where each issue has a `path` such as
`pieceTypes[2].abilities[0].effects[1].type` and a `message`.

## A Small Definition

```json
{
  "schemaVersion": 1,
  "id": "spellduel",
  "version": "1.0.0",
  "displayName": "Spellduel",
  "board": { "files": 6, "ranks": 6, "blocked": ["c3"] },
  "pieceTypes": [
    {
      "id": "mage",
      "displayName": "Mage",
      "movements": [{ "type": "stepper", "directions": "all" }],
      "abilities": [
        {
          "id": "freeze",
          "kind": "active",
          "displayName": "Freeze",
          "cost": { "mana": 1 },
          "consumesTurn": false,
          "target": { "range": 4, "occupancy": "enemy" },
          "effects": [{ "type": "add-target-status", "status": { "id": "frozen", "duration": 1 } }]
        }
      ]
    },
    {
      "id": "runner",
      "displayName": "Runner",
      "movements": [{ "type": "slider", "directions": "orthogonal", "maxSteps": 2 }],
      "abilities": [
        {
          "id": "revenge",
          "kind": "triggered",
          "displayName": "Revenge",
          "on": "piece:captured",
          "targetFrom": "event-at",
          "target": { "range": 0, "includeSelf": true, "occupancy": "enemy" },
          "when": [{ "type": "event-piece", "role": "subject", "isSource": true }],
          "effects": [{ "type": "remove-target-piece" }]
        }
      ]
    }
  ],
  "setup": {
    "pieces": [
      { "type": "mage", "owner": "white", "at": "a1" },
      { "type": "runner", "owner": "black", "at": "a4" }
    ]
  },
  "turn": { "resources": { "mana": 2 } },
  "objectives": [{ "type": "eliminated" }]
}
```

Squares are strings such as `"a1"`. Offsets are `[file, rank]` pairs. Players
default to `white` and `black`; the first one moves first and advances up the board.
Piece ids in `setup` are optional and default to `<owner>-<type>-<n>`.

## Vocabulary

- **Movements**: `slider` and `stepper` (`directions`: `orthogonal`, `diagonal`,
  `all` or a list of offsets; `slider` also takes `maxSteps`), `leaper` (`pattern`:
  `knight`, or `offsets`) and `pawn` (`promotesTo`, `doubleStepRanks`). A pawn must be
  the only movement of its piece type. En passant and castling are not available in
  JSON; write a TypeScript mode for those.
- **Abilities**: `active`, `triggered` (with `on`, and `targetFrom` to aim at a
  square of the event) and `passive` (only `preventsCapture`). Common fields are `cost`,
  `target`, `when` (a list of conditions that must all hold), `effects`,
  `priority`, `consumesTurn` and `allowsSelfCheck`.
- **Conditions**: `source-has-status`, `has-resource`, `turn`, `event-piece`,
  `all`, `any` and `not`.
- **Effects**: `teleport-source-to-target`, `remove-source`, `remove-target-piece`,
  `update-source-state`, `update-target-piece-state`, `add-source-status`,
  `add-target-status`, `remove-source-status`, `remove-target-status`,
  `set-source-ability-cooldown`, `open-reaction` and `change-resource`.
- **Turn**: `resources`, `allowPass`, `actionCosts` (for `move` and `pass`) and
  `endsWhenEmpty`. Without `endsWhenEmpty` one action ends the turn.
- **Objectives**: `checkmate`, `stalemate`, `royal-captured`, `eliminated`,
  `fifty-move-rule`, `threefold-repetition` and `reach-square`.

`modeVocabulary` lists every name for editors that want to offer choices, and
`schema/mode-definition.schema.json` is a JSON Schema for early feedback in editors.
The schema is advisory: `validateModeDefinition` is the authority, because it also
checks references, such as that a cost names a declared resource.

## What The Validator Checks

- Unknown keys, unknown `type` values and wrong types are issues. Nothing is
  ignored silently. The keys `__proto__`, `constructor` and `prototype` are rejected.
- Ids use lowercase letters, digits and dashes. Names that exist on every
  JavaScript object, such as `constructor`, are reserved.
- References must exist: piece types in the setup, promotions and conditions;
  declared resources in costs, conditions, effects and turn rules; abilities
  named by a cooldown.
- Setup pieces stand on distinct squares that are on the board and not blocked.
- An effect that needs a target square is allowed only where the ability has one.
- Everything is bounded. `modeLimits` lists the limits, for example 26 files and
  ranks, 400 squares, 64 piece types, 8 effects per ability and 256 KB of JSON text.

A triggered ability whose target does not fit its target rules does not trigger.
Other failures inside a trigger, such as spending a resource you do not have, reject
the whole action, as with any trigger.
