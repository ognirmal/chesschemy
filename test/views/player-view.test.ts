import { createGame, makeMove } from '../../src/index.js';
import type { GameState } from '../../src/index.js';
import {
  getAnimationEvents,
  getPlayerAnimationEvents,
  getPlayerView,
} from '../../src/views/index.js';
import { atomicMode, chess960Mode, fogOfWarMode } from '../../src/variants/index.js';
import { variantPosition } from '../support/perft.js';

function play(state: GameState, ...moves: readonly string[]): GameState {
  return moves.reduce((current, move) => makeMove(current, move), state);
}

const types = (events: readonly { type: string }[]): string[] => events.map((event) => event.type);

describe('getPlayerView', () => {
  it('shows the whole board in an open game, without private state', () => {
    const view = getPlayerView(createGame({ mode: chess960Mode, seed: 'secret' }), 'white');

    expect(view.pieces).toHaveLength(32);
    expect(view.legalActions.length).toBeGreaterThan(0);
    expect(view).not.toHaveProperty('random');
    expect(view).not.toHaveProperty('history');
    expect(view).not.toHaveProperty('positions');
    expect(JSON.parse(JSON.stringify(view))).toMatchObject({ playerId: 'white', ply: 0 });
  });

  it('gives legal actions only to the player to act', () => {
    expect(getPlayerView(createGame(), 'black').legalActions).toEqual([]);
    expect(() => getPlayerView(createGame(), 'red')).toThrow('Unknown player');
  });

  it('hides unseen pieces in fog of war', () => {
    const game = createGame({ mode: fogOfWarMode });
    const view = getPlayerView(game, 'white');

    expect(view.pieces).toHaveLength(16);
    expect(view.pieces.every((piece) => piece.owner === 'white')).toBe(true);
    expect(view.data).toEqual({});
    // Own pieces plus ranks three and four.
    expect(view.visibleSquares).toHaveLength(32);
  });

  it('does not say that a fogged king is in check', () => {
    const game = play(createGame({ mode: fogOfWarMode }), 'e4', 'f6', 'Qh5');

    expect(getPlayerView(game, 'black').inCheck).toBe(false);
  });

  it('wins fog of war by capturing the king and then reveals the board', () => {
    const game = play(createGame({ mode: fogOfWarMode }), 'e4', 'f6', 'Qh5', 'a6', 'Qxe8');
    const view = getPlayerView(game, 'black');

    expect(game.result).toEqual({ kind: 'won', winner: 'white', reason: 'royal-captured' });
    expect(view.pieces).toHaveLength(game.pieces.length);
    expect(view.visibleSquares).toBeUndefined();
  });
});

describe('animation events', () => {
  const after = (state: GameState, move: string) =>
    getAnimationEvents(state, makeMove(state, move));

  it('describes a capture before the turn change', () => {
    const state = play(createGame(), 'e4', 'd5');

    expect(types(after(state, 'exd5'))).toEqual(['move', 'capture', 'turn']);
  });

  it('finds the pawn taken en passant and both castling pieces', () => {
    const passed = play(createGame(), 'e4', 'a6', 'e5', 'd5');
    expect(after(passed, 'exd6')[1]).toMatchObject({ type: 'capture', at: { file: 4, rank: 5 } });

    const castling = play(createGame(), 'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5');
    expect(types(after(castling, 'O-O'))).toEqual(['move', 'move', 'turn']);
  });

  it('describes a promotion, a check and the end of the game', () => {
    const promoting = variantPosition(atomicMode, '7k/P7/8/8/8/8/8/4K3 w');
    expect(types(after(promoting, 'a8=Q'))).toEqual(['move', 'transform', 'turn', 'check']);

    const mating = play(createGame(), 'f3', 'e5', 'g4');
    expect(types(after(mating, 'Qh4'))).toEqual(['move', 'turn', 'check', 'game-over']);
  });

  it('moves the capturing piece before it explodes', () => {
    const state = play(createGame({ mode: atomicMode }), 'Nc3', 'd5');
    const events = after(state, 'Nxd5');

    expect(types(events)).toEqual(['move', 'capture', 'remove', 'turn']);
  });

  it('needs two consecutive states', () => {
    const game = createGame();

    expect(() => getAnimationEvents(game, game)).toThrow('one action later');
  });

  it('tells a fogged player nothing about moves out of sight', () => {
    const before = createGame({ mode: fogOfWarMode });
    const moved = makeMove(before, 'e4');

    expect(types(getPlayerAnimationEvents(before, moved, 'black'))).toEqual(['turn']);
    expect(types(getPlayerAnimationEvents(before, moved, 'white'))).toEqual(['move', 'turn']);
  });
});
