import { createGame, makeMove, getLegalDestinations, validateMove } from 'chesschemy';

let game = createGame();

console.log({
  activePlayer: game.turn.activePlayer,
  pieceCount: game.pieces.length,
  ruleset: game.ruleset.displayName,
});

console.log({
  moves: getLegalDestinations(game, 'e2'),
});

const validation = validateMove(game, 'e2', 'e4');

if (!validation.valid) {
  throw new Error(validation.reason);
}

game = makeMove(game, 'e2', 'e4');

console.log({
  activePlayer: game.turn.activePlayer,
  status: game.result,
});
