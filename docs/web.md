# Web Integration

The server holds the authoritative state. Browsers send plain actions and receive
player views. Chesschemy provides the rules; your application provides transport,
accounts and storage.

## Accept actions

```ts
import { submitAction } from 'chesschemy/server';

const result = submitAction(game, message.action, {
  playerId: session.playerId, // from your session, never from the message
  expectedPly: message.ply, // rejects double and late submissions
});

if (result.ok) {
  game = result.state;
} else {
  reply({ code: result.code, reason: result.reason });
}
```

`submitAction` never trusts the input and does not throw for bad input. The codes
are `invalid-input`, `game-over`, `not-your-turn`, `stale`, `illegal` and
`mode-error`. Send back one of the `legalActions` from the player's view, unchanged.

## Send views

```ts
import { getPlayerAnimationEvents, getPlayerView } from 'chesschemy/views';

const view = getPlayerView(game, playerId); // safe to send to this player
const events = getPlayerAnimationEvents(before, game, playerId); // what to animate
```

A view holds no history, random seed or repetition counts. In a hidden-information
mode it also leaves out unseen pieces, mode data and check.

## Matches: clocks, resign and draws

A `Match` is a game plus what is not on the board. The server passes the time in,
so replaying the same inputs gives the same result.

```ts
import { createMatch, flagTimeout, playMatchAction, serializeMatch } from 'chesschemy/match';

let match = createMatch(game, {
  timeControl: { initialMs: 300_000, incrementMs: 2000 },
  now: Date.now(),
});

const played = playMatchAction(match, message.action, { playerId, now: Date.now() });
match = played.match; // store it even when `ok` is false: the flag may have fallen
```

- `flagTimeout(match, { now })` ends a match on time. Call it from a server timer.
- `resign`, `offerDraw`, `acceptDraw`, `declineDraw` and `claimDraw` return a new
  match and throw a `ValidationError` when the command is not allowed.
- `match.result` is the final word: it includes resignation, time and agreement,
  which `match.game.result` cannot show.
- `serializeMatch` stores everything, including hidden pieces. Do not send it to players.

## In the browser

```ts
import { createGame } from 'chesschemy/browser';
```

Pages without a bundler can load `dist/browser/chesschemy.global.js`, which defines
`Chesschemy`.
