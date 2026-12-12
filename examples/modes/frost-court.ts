/**
 * Frost Court: standard chess where bishops can freeze an enemy instead of moving.
 *
 * A frozen piece cannot move and gives no check for its owner's next turn, so a
 * freeze can escape check, break a defence or set up mate. Kings are immune.
 */
import type { AbilityDefinition } from 'chesschemy/abilities';
import type { GameMode } from 'chesschemy/core';
import { addTargetStatus, setSourceAbilityCooldown } from 'chesschemy/effects';
import { createStandardMode } from 'chesschemy/modes';
import { definePiece, standardPieceTypes } from 'chesschemy/pieces';

const freeze: AbilityDefinition = {
  id: 'freeze',
  kind: 'active',
  displayName: 'Freeze',
  target: { range: 3, occupancy: 'enemy' },
  // Without this a player could freeze a king, which does nothing, to pass the turn.
  canActivate: ({ state, target }) =>
    !state.pieces.some(
      (piece) =>
        piece.typeId === 'king' &&
        piece.position.file === target?.file &&
        piece.position.rank === target.rank,
    ),
  effects: [
    addTargetStatus({ id: 'frozen', duration: 1 }),
    // Counts the turn it is used, so the bishop rests for three turns.
    setSourceAbilityCooldown('freeze', 4),
  ],
};

const frostBishops = standardPieceTypes
  .filter((type) => type.id === 'bishop')
  .map((type) => definePiece({ ...type, abilities: [freeze] }));

export const frostCourtMode: GameMode = createStandardMode({
  id: 'frost-court',
  version: '1.0.0',
  displayName: 'Frost Court',
  replacedPieceTypes: frostBishops,
});
