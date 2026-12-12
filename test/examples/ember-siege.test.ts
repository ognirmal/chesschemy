import { emberSiegeMode } from '../../examples/modes/ember-siege.js';
import { applyAction, createGame, getLegalActions } from '../../src/index.js';
import { playout } from '../support/playout.js';

describe('ember siege, a fully custom mode', () => {
  const game = createGame({ mode: emberSiegeMode });
  const summon = getLegalActions(game).find((action) => action.kind === 'summon');

  it('spends action points and passes the turn when they run out', () => {
    const move = getLegalActions(game).find((action) => action.kind === 'move');
    const moved = applyAction(game, move ?? { kind: 'pass' });

    expect(moved.turn).toMatchObject({ activePlayer: 'white', resources: { actionPoints: 1 } });
    expect(getLegalActions(moved).some((action) => action.kind === 'summon')).toBe(false);
  });

  it('adds a piece with its own action kind', () => {
    const summoned = applyAction(game, summon ?? { kind: 'pass' });

    expect(summoned.pieces).toHaveLength(game.pieces.length + 1);
    expect(summoned.turn.activePlayer).toBe('black');
  });

  it('stays savable and viewable through a random game', () => {
    expect(playout(emberSiegeMode, 'embers', 80).history.length).toBeGreaterThan(0);
  }, 60_000);
});
