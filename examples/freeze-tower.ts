import type { AbilityDefinition } from 'chesschemy/abilities';
import { activateAbility } from 'chesschemy/abilities';
import { createCustomGame } from 'chesschemy/core';
import { addTargetStatus } from 'chesschemy/effects';
import type { PieceBehaviorContext } from 'chesschemy/movement';
import { BasePiece } from 'chesschemy/pieces';
import { generateLegalMoves } from 'chesschemy/rules';
import { hasPieceStatus } from 'chesschemy/statuses';

class FreezeTower extends BasePiece {
  public readonly id = 'freeze-tower';
  public readonly displayName = 'Freeze Tower';
  public override readonly abilities: readonly AbilityDefinition[] = [
    {
      id: 'freeze',
      kind: 'active',
      displayName: 'Freeze',
      target: { range: 4, occupancy: 'enemy' },
      effects: [addTargetStatus({ id: 'frozen', duration: 1 })],
    },
  ];

  public override canMovePiece(_context: PieceBehaviorContext): boolean {
    void _context;
    return false;
  }
}

const freezeTower = new FreezeTower();

const game = createCustomGame({
  board: { files: 8, ranks: 8 },
  pieces: [
    {
      id: 'white-freeze-tower',
      typeId: 'freeze-tower',
      owner: 'white',
      position: { file: 3, rank: 3 },
    },
    { id: 'white-king', typeId: 'king', owner: 'white', position: { file: 1, rank: 1 } },
    { id: 'black-rook', typeId: 'rook', owner: 'black', position: { file: 5, rank: 5 } },
    { id: 'black-king', typeId: 'king', owner: 'black', position: { file: 8, rank: 8 } },
  ],
  pieceTypes: [freezeTower],
  ruleset: {
    id: 'freeze-tower-demo',
    version: '1.0.0',
    displayName: 'Freeze Tower Demo',
  },
});

const frozenGame = activateAbility(game, {
  pieceId: 'white-freeze-tower',
  abilityId: 'freeze',
  target: { file: 5, rank: 5 },
});

const rook = frozenGame.pieces.find((piece) => piece.id === 'black-rook');
const rookMoves = generateLegalMoves(frozenGame, { playerId: 'black' }).filter(
  (move) => move.pieceId === 'black-rook',
);

console.log({
  rookIsFrozen: rook === undefined ? false : hasPieceStatus(rook, 'frozen'),
  rookMoves,
  activePlayer: frozenGame.turn.activePlayer,
});
