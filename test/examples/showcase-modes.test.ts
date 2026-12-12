import { chasmCrownMode } from '../../examples/modes/chasm-crown.js';
import { frostCourtMode } from '../../examples/modes/frost-court.js';
import { shuffledHillMode } from '../../examples/modes/shuffled-hill.js';
import { activateAbility, createGame, makeMove, validateAbility } from '../../src/index.js';
import { playout } from '../support/playout.js';

describe('showcase modes', () => {
  it.each([frostCourtMode, shuffledHillMode, chasmCrownMode])(
    '$id stays playable through a random game',
    (mode) => {
      expect(playout(mode, 'showcase', 60).history.length).toBeGreaterThan(0);
    },
    60_000,
  );

  it('lets a Frost Court bishop freeze a piece but not a king', () => {
    // 1. d3 e5 2. Bg5: the bishop on g5 is now three squares from the queen on d8.
    let game = createGame({ mode: frostCourtMode });
    for (const [from, to] of [
      ['d2', 'd3'],
      ['e7', 'e5'],
      ['c1', 'g5'],
      ['a7', 'a6'],
    ] as const) {
      game = makeMove(game, from, to);
    }

    const bishop = game.pieces.find((piece) => piece.id === 'white-bishop-3');
    expect(bishop?.position).toEqual({ file: 7, rank: 5 });
    const input = { pieceId: 'white-bishop-3', abilityId: 'freeze' };

    expect(validateAbility(game, { ...input, target: { file: 5, rank: 8 } }).valid).toBe(false);

    const frozen = activateAbility(game, { ...input, target: { file: 4, rank: 8 } });
    const queen = frozen.pieces.find((piece) => piece.id === 'black-queen-4');
    expect(queen?.state?.statuses).toMatchObject([{ id: 'frozen' }]);
  });
});
