/**
 * Ember Siege: a mode written entirely in TypeScript, using every extension point.
 *
 * There is no king. Destroy the enemy banner to win. Each turn has two action
 * points: a move costs one, a fireball or a summon costs both.
 */
import type { AbilityDefinition } from 'chesschemy/abilities';
import { defineMode } from 'chesschemy/core';
import type { ActionType, GameMode, GameState, Objective, Piece } from 'chesschemy/core';
import type { EffectDefinition } from 'chesschemy/effects';
import { leaper, slider, stepper } from 'chesschemy/movement';
import { definePiece } from 'chesschemy/pieces';

const MAX_GRUNTS = 6;

const isBeside = (a: Piece['position'], b: Piece['position']): boolean =>
  Math.max(Math.abs(a.file - b.file), Math.abs(a.rank - b.rank)) <= 1;

// A custom effect: a pure function from one state to the next.
const scorch: EffectDefinition = {
  id: 'scorch',
  description: 'Destroys every grunt on and around the target square.',
  apply: ({ state, target }) =>
    target === undefined
      ? state
      : {
          ...state,
          pieces: state.pieces.filter(
            (piece) => piece.typeId !== 'grunt' || !isBeside(piece.position, target),
          ),
        },
};

const fireball: AbilityDefinition = {
  id: 'fireball',
  kind: 'active',
  displayName: 'Fireball',
  cost: { actionPoints: 2 },
  target: { range: 3, occupancy: 'enemy' },
  effects: [scorch],
};

const pieceTypes = [
  definePiece({ id: 'banner', displayName: 'Banner', canMove: false, canCapture: false }),
  definePiece({
    id: 'grunt',
    displayName: 'Grunt',
    movements: [stepper({ directions: 'all' })],
  }),
  definePiece({
    id: 'pyromancer',
    displayName: 'Pyromancer',
    movements: [slider({ directions: 'diagonal', maxSteps: 2 })],
    abilities: [fireball],
  }),
  definePiece({ id: 'rider', displayName: 'Rider', movements: [leaper({ pattern: 'knight' })] }),
];

// A custom action kind: the banner calls a new grunt to a free square beside it.
const summon: ActionType = {
  kind: 'summon',
  cost: { actionPoints: 2 },
  generate: (state, { playerId }) => {
    const own = state.pieces.filter((piece) => piece.owner === playerId);
    const banner = own.find((piece) => piece.typeId === 'banner');
    if (banner === undefined || own.filter((p) => p.typeId === 'grunt').length >= MAX_GRUNTS) {
      return [];
    }

    const squares = [-1, 0, 1].flatMap((file) =>
      [-1, 0, 1].map((rank) => ({
        file: banner.position.file + file,
        rank: banner.position.rank + rank,
      })),
    );

    return squares
      .filter(
        ({ file, rank }) =>
          file >= 1 &&
          rank >= 1 &&
          file <= state.board.files &&
          rank <= state.board.ranks &&
          !state.pieces.some((p) => p.position.file === file && p.position.rank === rank),
      )
      .map((to) => ({ kind: 'summon', pieceId: banner.id, to }));
  },
  apply: (state, action, { playerId }) => {
    const { to } = action;
    if (to === undefined) {
      return { state, events: [] };
    }

    const piece: Piece = {
      id: `${playerId}-grunt-${String(state.history.length)}`,
      typeId: 'grunt',
      owner: playerId,
      position: to,
    };

    return {
      state: { ...state, pieces: [...state.pieces, piece] },
      events: [{ kind: 'piece:added', piece }],
    };
  },
};

// A custom win condition.
const bannerFallen: Objective = {
  id: 'banner-fallen',
  check: (state: GameState) => {
    const [white, black] = state.mode.players;
    const stands = (owner: string): boolean =>
      state.pieces.some((piece) => piece.owner === owner && piece.typeId === 'banner');

    if (!stands(white)) {
      return { kind: 'won', winner: black, reason: 'banner-fallen' };
    }

    return stands(black) ? undefined : { kind: 'won', winner: white, reason: 'banner-fallen' };
  },
};

function army(owner: string, home: number, front: number): Piece[] {
  const place = (typeId: string, file: number, rank: number): Piece => ({
    id: `${owner}-${typeId}-${String(file)}`,
    typeId,
    owner,
    position: { file, rank },
  });

  return [
    place('banner', 4, home),
    place('pyromancer', 3, home),
    place('rider', 2, home),
    place('rider', 6, home),
    ...[3, 4, 5].map((file) => place('grunt', file, front)),
  ];
}

export const emberSiegeMode: GameMode = defineMode({
  id: 'ember-siege',
  version: '1.0.0',
  displayName: 'Ember Siege',
  board: {
    files: 7,
    ranks: 8,
    blocked: [
      { file: 2, rank: 4 },
      { file: 6, rank: 5 },
    ],
  },
  players: ['white', 'black'],
  pieceTypes,
  actions: [summon],
  turn: {
    resources: { actionPoints: 2 },
    allowPass: true,
    getCost: (_state, action) => (action.kind === 'move' ? { actionPoints: 1 } : undefined),
    afterAction: (state, action) =>
      action.kind === 'pass' || state.turn.resources.actionPoints === 0 ? 'end' : 'continue',
  },
  objectives: [bannerFallen],
  setup: () => ({ pieces: [...army('white', 1, 2), ...army('black', 8, 7)] }),
});
