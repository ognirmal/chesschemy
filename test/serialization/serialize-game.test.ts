import type { PieceType } from '../../src/index.js';
import { chessState } from '../support/chess-state.js';
import type { Coordinate, GameState, Piece, PlayerId } from '../../src/index.js';
import { createGame } from '../../src/core/index.js';
import { ModeLibrary } from '../../src/modes/index.js';
import { definePiece } from '../../src/pieces/index.js';
import { generateLegalMoves } from '../../src/rules/index.js';
import { stepper } from '../../src/movement/index.js';
import { deserializeGame, serializeGame } from '../../src/serialization/index.js';

describe('game state serialization', () => {
  it('round-trips the standard initial state', () => {
    const state = createGame();
    const serialized = serializeGame(state);

    expect(deserializeGame(serialized)).toEqual(state);
    expect(deserializeGame(serializeGame(state))).toEqual(state);
  });

  it('preserves JSON-friendly piece statuses', () => {
    const state = gameState([
      piece(
        'white-rook',
        'rook',
        'white',
        { file: 1, rank: 2 },
        {
          statuses: [{ id: 'shielded', duration: 2, data: { source: 'test' } }],
        },
      ),
      piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
      piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
    ]);

    expect(
      deserializeGame(serializeGame(state), { library: new ModeLibrary([state.mode]) }),
    ).toEqual(state);
  });

  it('rejects malformed statuses', () => {
    const state = gameState([
      piece(
        'white-rook',
        'rook',
        'white',
        { file: 1, rank: 2 },
        {
          statuses: [{ id: 'bad', duration: 0 }],
        },
      ),
      piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
      piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
    ]);

    expect(() => serializeGame(state)).toThrow(
      'Piece white-rook status 0 duration must be a positive integer.',
    );
  });

  it('rejects non-JSON piece state', () => {
    const state = gameState([
      piece(
        'white-king',
        'king',
        'white',
        { file: 1, rank: 1 },
        {
          calculate: () => 1,
        },
      ),
      piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
    ]);

    expect(() => serializeGame(state)).toThrow(
      'Piece white-king state.calculate must be JSON-serializable.',
    );
  });

  it('saves the mode by id and version and reattaches it on restore', () => {
    const wazir = definePiece({
      id: 'wazir',
      displayName: 'Wazir',
      movements: [stepper({ directions: 'orthogonal' })],
    });
    const state = gameState(
      [
        piece('white-wazir', 'wazir', 'white', { file: 4, rank: 4 }),
        piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
        piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
      ],
      [wazir],
    );

    const serialized = serializeGame(state);
    expect(serialized.mode).toEqual({ id: 'test-chess', version: '1.0.0' });
    expect('mode' in serialized.state).toBe(false);
    expect(() => deserializeGame(serialized)).toThrow('Unknown game mode: test-chess@1.0.0.');

    const restored = deserializeGame(JSON.parse(JSON.stringify(serialized)) as typeof serialized, {
      library: new ModeLibrary([state.mode]),
    });

    expect(restored).toEqual(state);
    expect(
      generateLegalMoves(restored)
        .filter((move) => move.pieceId === 'white-wazir')
        .map((move) => `${String(move.to.file)},${String(move.to.rank)}`)
        .sort(),
    ).toEqual(['3,4', '4,3', '4,5', '5,4']);
  });
});

function gameState(pieces: readonly Piece[], pieceTypes: readonly PieceType[] = []): GameState {
  return chessState({ pieces, pieceTypes });
}

function piece(
  id: string,
  typeId: string,
  owner: PlayerId,
  position: Coordinate,
  state?: Record<string, unknown>,
): Piece {
  return {
    id,
    typeId: typeId,
    owner,
    position,
    ...(state === undefined ? {} : { state }),
  };
}
