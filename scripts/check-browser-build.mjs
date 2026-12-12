/**
 * Loads both browser bundles without any Node.js globals and plays a move with
 * each. Run `npm run build` first.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const bundle = readFileSync(
  new URL('../dist/browser/chesschemy.global.js', import.meta.url),
  'utf8',
);
const module = readFileSync(new URL('../dist/browser/index.js', import.meta.url), 'utf8');

for (const [name, source] of [
  ['global', bundle],
  ['module', module],
]) {
  assert.doesNotMatch(source, /\brequire\(|["']node:/u, `${name} bundle must not use Node.js`);
}

// A bare context has the language built-ins only: no process, require or Buffer.
const context = vm.createContext({});
vm.runInContext(bundle, context);
const played = vm.runInContext(
  `Chesschemy.makeMove(Chesschemy.createGame({ mode: Chesschemy.chess960Mode, seed: 1 }), 'e4')
     .turn.activePlayer`,
  context,
);
assert.equal(played, 'black');

const { createGame, makeMove } = await import('../dist/browser/index.js');
assert.equal(makeMove(createGame(), 'e4').turn.activePlayer, 'black');

console.log('browser bundles: ok');
