import { addSourceStatus } from '../../src/effects/index.js';
import type { PieceType } from '../../src/index.js';
import { chessState } from '../support/chess-state.js';
import type { Coordinate, GameState, Piece, PlayerId } from '../../src/index.js';
import type { AbilityDefinition } from '../../src/abilities/index.js';
import { addTargetStatus, setSourceAbilityCooldown } from '../../src/effects/index.js';
import { definePiece } from '../../src/pieces/index.js';
import { generateLegalMoves, makeMove } from '../../src/rules/index.js';
import { getPieceStatus, hasAbilityCooldown, hasPieceStatus } from '../../src/statuses/index.js';
import { activateAbility, validateAbility } from '../../src/abilities/index.js';

describe('statuses', () => {
  it('blocks movement while frozen and expires after the frozen player ends a turn', () => {
    const freeze: AbilityDefinition = {
      id: 'freeze',
      kind: 'active',
      displayName: 'Freeze',
      target: { range: 4, occupancy: 'enemy' },
      effects: [addTargetStatus({ id: 'frozen', duration: 1 })],
    };
    const mage = definePiece({
      id: 'mage',
      displayName: 'Mage',
      abilities: [freeze],
    });
    const state = gameState(
      [
        piece('white-mage', 'mage', 'white', { file: 2, rank: 2 }),
        piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
        piece('black-rook', 'rook', 'black', { file: 4, rank: 4 }),
        piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
      ],
      [mage],
    );

    const frozenState = activateAbility(state, {
      pieceId: 'white-mage',
      abilityId: 'freeze',
      target: { file: 4, rank: 4 },
    });

    const frozenRook = frozenState.pieces.find((candidate) => candidate.id === 'black-rook');
    expect(frozenRook === undefined ? false : hasPieceStatus(frozenRook, 'frozen')).toBe(true);
    expect(
      generateLegalMoves(frozenState, { playerId: 'black' }).filter(
        (move) => move.pieceId === 'black-rook',
      ),
    ).toEqual([]);

    const thawedState = makeMove(frozenState, {
      pieceId: 'black-king',
      to: { file: 8, rank: 7 },
    });
    const thawedRook = thawedState.pieces.find((candidate) => candidate.id === 'black-rook');

    expect(thawedRook === undefined ? true : hasPieceStatus(thawedRook, 'frozen')).toBe(false);
    expect(
      generateLegalMoves(thawedState, { playerId: 'black' }).some(
        (move) => move.pieceId === 'black-rook',
      ),
    ).toBe(true);
  });

  it('supports cooldown statuses in ability predicates', () => {
    const blink: AbilityDefinition = {
      id: 'blink',
      kind: 'active',
      displayName: 'Blink',
      consumesTurn: false,
      effects: [setSourceAbilityCooldown('blink', 1)],
      canActivate: ({ source }) => !hasAbilityCooldown(source, 'blink'),
    };
    const mage = definePiece({
      id: 'mage',
      displayName: 'Mage',
      abilities: [blink],
    });
    const state = gameState(
      [
        piece('white-mage', 'mage', 'white', { file: 2, rank: 2 }),
        piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
        piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
      ],
      [mage],
    );

    const nextState = activateAbility(state, {
      pieceId: 'white-mage',
      abilityId: 'blink',
    });
    const mageAfterBlink = nextState.pieces.find((candidate) => candidate.id === 'white-mage');

    expect(
      mageAfterBlink === undefined ? undefined : getPieceStatus(mageAfterBlink, 'cooldown:blink'),
    ).toEqual({ id: 'cooldown:blink', duration: 1 });
    expect(
      validateAbility(nextState, {
        pieceId: 'white-mage',
        abilityId: 'blink',
      }),
    ).toEqual({
      valid: false,
      reason: 'Ability blink is on cooldown.',
    });
  });

  it('does not let effects add statuses to immune pieces', () => {
    const king = piece('white-king', 'king', 'white', { file: 1, rank: 1 });
    const state = gameState([king, piece('black-king', 'king', 'black', { file: 8, rank: 8 })]);
    const next = addSourceStatus({ id: 'frozen', duration: 1 }).apply({
      state,
      source: king,
      ability: { id: 'chill', kind: 'active', displayName: 'Chill', effects: [] },
      action: { kind: 'ability', pieceId: king.id, abilityId: 'chill' },
    });

    expect(next).toBe(state);
  });
});

function gameState(
  pieces: readonly Piece[],
  pieceTypes: readonly PieceType[] = [],
  activePlayer: PlayerId = 'white',
): GameState {
  return chessState({ pieces, pieceTypes, activePlayer });
}

function piece(id: string, typeId: string, owner: PlayerId, position: Coordinate): Piece {
  return {
    id,
    typeId: typeId,
    owner,
    position,
  };
}
