import { isSameCoordinate, toCoordinate, ValidationError } from '../core/index.js';
import type {
  Action,
  ActionType,
  Coordinate,
  GameMode,
  GameState,
  Move,
  Piece,
  PlayerId,
  SquareInput,
} from '../core/index.js';
import {
  createStandardMode,
  createStandardSetup,
  standardRules,
  updateStandardData,
} from '../modes/index.js';
import { isInCheck } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

const droppable = ['pawn', 'knight', 'bishop', 'rook', 'queen'] as const;

/** How many captured pieces of each type a player holds. */
export type Pocket = Readonly<Record<(typeof droppable)[number], number>>;

/** Puts a captured piece back on the board instead of making a move. */
export interface DropAction extends Action {
  readonly kind: 'drop';
  readonly to: Coordinate;
  readonly data: { readonly typeId: string };
}

const emptyPocket: Pocket = { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 };

export function createDropAction(typeId: string, square: SquareInput): DropAction {
  return { kind: 'drop', to: toCoordinate(square), data: { typeId } };
}

export function getPocket(state: GameState, playerId: PlayerId): Pocket {
  const pockets = state.data.pockets as Readonly<Record<PlayerId, Pocket>> | undefined;
  return pockets?.[playerId] ?? emptyPocket;
}

function withPocketChange(
  state: GameState,
  data: GameState['data'],
  playerId: PlayerId,
  typeId: (typeof droppable)[number],
  change: number,
): GameState['data'] {
  const pocket = getPocket({ ...state, data }, playerId);
  return {
    ...data,
    pockets: {
      ...(data.pockets as object | undefined),
      [playerId]: { ...pocket, [typeId]: pocket[typeId] + change },
    },
  };
}

/** A captured piece joins the capturer's pocket. Promoted pieces go back to pawns. */
function collectCapture(previous: GameState, move: Move, next: GameState): GameState {
  const at = move.captureSquare ?? move.to;
  const mover = previous.pieces.find((piece) => piece.id === move.pieceId);
  const captured = previous.pieces.find(
    (piece) => piece.owner !== mover?.owner && isSameCoordinate(piece.position, at),
  );

  // Marked so that it returns to the pocket as a pawn when captured.
  const pieces =
    move.promotionTypeId === undefined
      ? next.pieces
      : next.pieces.map((piece) =>
          piece.id === move.pieceId
            ? { ...piece, state: { ...piece.state, promoted: true } }
            : piece,
        );

  if (mover === undefined || captured === undefined) {
    return pieces === next.pieces ? next : { ...next, pieces };
  }

  const typeId = captured.state?.promoted === true ? 'pawn' : captured.typeId;
  const pocketType = droppable.find((candidate) => candidate === typeId);
  return {
    ...next,
    pieces,
    data:
      pocketType === undefined
        ? next.data
        : withPocketChange(next, next.data, mover.owner, pocketType, 1),
  };
}

function createDroppedPiece(
  state: GameState,
  playerId: PlayerId,
  typeId: string,
  to: Coordinate,
): Piece {
  const ids = new Set(state.pieces.map((piece) => piece.id));
  let number = state.history.length + 1;
  let id: string;
  do {
    id = `${playerId}-${typeId}-drop-${String(number)}`;
    number += 1;
  } while (ids.has(id));

  return { id, typeId, owner: playerId, position: to };
}

function generateDrops(state: GameState, playerId: PlayerId): readonly DropAction[] {
  const pocket = getPocket(state, playerId);
  const types = droppable.filter((typeId) => pocket[typeId] > 0);
  if (types.length === 0) {
    return [];
  }

  const occupied = new Set(
    state.pieces.map((piece) => `${String(piece.position.file)},${String(piece.position.rank)}`),
  );
  // Adding a piece can only block a line, so only a player in check must test each drop.
  const inCheck = isInCheck(state, playerId);
  const drops: DropAction[] = [];

  for (let rank = 1; rank <= state.board.ranks; rank += 1) {
    for (let file = 1; file <= state.board.files; file += 1) {
      if (occupied.has(`${String(file)},${String(rank)}`)) {
        continue;
      }

      for (const typeId of types) {
        if (typeId === 'pawn' && (rank === 1 || rank === state.board.ranks)) {
          continue;
        }

        const to = { file, rank };
        const blocksCheck =
          !inCheck ||
          !isInCheck(
            {
              ...state,
              pieces: [...state.pieces, createDroppedPiece(state, playerId, typeId, to)],
            },
            playerId,
          );
        if (blocksCheck) {
          drops.push({ kind: 'drop', to, data: { typeId } });
        }
      }
    }
  }

  return drops;
}

const dropActionType: ActionType = {
  kind: 'drop',
  generate: (state, { playerId }) => generateDrops(state, playerId),
  apply: (state, action, { playerId }) => {
    const typeId = droppable.find((candidate) => candidate === action.data?.typeId);
    if (typeId === undefined || action.to === undefined) {
      throw new ValidationError('A drop needs a piece type and a square.');
    }

    const piece = createDroppedPiece(state, playerId, typeId, action.to);
    const { enPassantTarget: _expired, ...data } = state.data;

    return {
      state: {
        ...state,
        pieces: [...state.pieces, piece],
        data: withPocketChange(state, data, playerId, typeId, -1),
        turn: { ...state.turn, halfMoveClock: state.turn.halfMoveClock + 1 },
      },
      events: [{ kind: 'piece:added', piece }],
    };
  },
};

function validatePockets(state: GameState): void {
  for (const playerId of state.mode.players) {
    const pocket: unknown = getPocket(state, playerId);
    const counts = droppable.map((typeId) => (pocket as Record<string, unknown>)[typeId]);

    if (!counts.every((count) => Number.isInteger(count) && (count as number) >= 0)) {
      throw new ValidationError(`The pocket of ${playerId} needs a count for each piece type.`);
    }
  }
}

/**
 * Crazyhouse. Captured pieces change sides and can be dropped back with a `drop`
 * action (`createDropAction`). Pawns cannot be dropped on the first or last rank.
 */
export const crazyhouseMode: GameMode = createStandardMode({
  id: 'crazyhouse',
  version: VARIANT_VERSION,
  displayName: 'Crazyhouse',
  actions: [dropActionType],
  setup: () => {
    const setup = createStandardSetup();
    return {
      ...setup,
      data: { ...setup.data, pockets: { white: emptyPocket, black: emptyPocket } },
    };
  },
  // Material never leaves the game, so neither of these draws applies.
  insufficientMaterial: 'off',
  fiftyMoveRule: 'off',
  rules: {
    ...standardRules,
    updateData: updateStandardData,
    afterMove: collectCapture,
    validateState: (state) => {
      standardRules.validateState?.(state);
      validatePockets(state);
    },
    canStillWin: () => true,
  },
});
