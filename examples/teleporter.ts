import type { AbilityDefinition } from 'chesschemy/abilities';
import { createCustomGame, getPieceAt } from 'chesschemy';
import { activateAbility, validateAbility } from 'chesschemy/abilities';
import { teleportSourceToTarget } from 'chesschemy/effects';
import type { MoveCandidate, PieceBehaviorContext } from 'chesschemy/movement';
import { BasePiece } from 'chesschemy/pieces';

class Teleporter extends BasePiece {
  public readonly id = 'teleporter';
  public readonly displayName = 'Teleporter';
  public override readonly abilities: readonly AbilityDefinition[] = [
    {
      id: 'blink',
      kind: 'active',
      displayName: 'Blink',
      target: { range: 3, occupancy: 'empty' },
      effects: [teleportSourceToTarget()],
    },
  ];

  public override generateMoves(context: PieceBehaviorContext): readonly MoveCandidate[] {
    return this.step(context, 'orthogonal');
  }
}

const teleporter = new Teleporter();

const game = createCustomGame({
  board: { files: 8, ranks: 8 },
  pieces: [
    {
      id: 'white-teleporter',
      typeId: 'teleporter',
      owner: 'white',
      position: { file: 4, rank: 4 },
    },
    { id: 'white-king', typeId: 'king', owner: 'white', position: { file: 1, rank: 1 } },
    { id: 'black-king', typeId: 'king', owner: 'black', position: { file: 8, rank: 8 } },
  ],
  pieceTypes: [teleporter],
  ruleset: {
    id: 'teleporter-demo',
    version: '1.0.0',
    displayName: 'Teleporter Demo',
  },
});

const input = {
  pieceId: 'white-teleporter',
  abilityId: 'blink',
  target: { file: 6, rank: 5 },
};

const validation = validateAbility(game, input);
if (!validation.valid) {
  throw new Error(validation.reason);
}

const nextGame = activateAbility(game, input);

console.log({
  teleporter: getPieceAt(nextGame, { file: 6, rank: 5 }),
  activePlayer: nextGame.turn.activePlayer,
  history: nextGame.history,
});
