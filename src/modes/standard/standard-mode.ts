import { defineMode } from '../../core/mode.js';
import type {
  ActionType,
  DrawClaim,
  GameMode,
  GameSetup,
  ModeRules,
  Objective,
  SetupContext,
} from '../../core/mode.js';
import type { BoardSpec, Piece, PlayerId } from '../../core/types.js';
import type { PieceType } from '../../pieces/piece-type.js';
import { standardPieceTypes } from '../../pieces/standard-piece-types.js';
import { isInsufficientMaterial } from '../../rules/game-outcome.js';
import {
  checkmate,
  fiftyMoveRule,
  stalemate,
  threefoldRepetition,
} from '../../rules/objectives.js';
import { generateCastlingMoves } from './castling.js';
import { parseMoveNotation } from './san.js';
import {
  getStandardPositionKey,
  resetsHalfMoveClock,
  updateStandardData,
  validatePromotion,
} from './standard-rules.js';
import { validateStandardState } from './validate-standard.js';

/** `claim` leaves the draw to the players instead of ending the game. */
export type DrawRule = 'automatic' | 'claim' | 'off';

export const insufficientMaterial: Objective = {
  id: 'insufficient-material',
  check: (state) =>
    isInsufficientMaterial(state) ? { kind: 'draw', reason: 'insufficient-material' } : undefined,
};

export const standardRules: ModeRules = {
  generateExtraMoves: generateCastlingMoves,
  validateMove: validatePromotion,
  updateData: updateStandardData,
  resetsHalfMoveClock,
  getPositionKey: getStandardPositionKey,
  parseNotation: parseMoveNotation,
  validateState: validateStandardState,
  // A lone king cannot mate, so it does not win when the opponent runs out of time.
  canStillWin: (state, playerId) =>
    state.pieces.some((piece) => piece.owner === playerId && piece.typeId !== 'king'),
};

export interface StandardModeOptions {
  readonly id?: string;
  readonly version?: string;
  readonly displayName?: string;
  readonly board?: BoardSpec;
  readonly players?: readonly [PlayerId, PlayerId];
  /** Piece types added to the standard six. */
  readonly pieceTypes?: readonly PieceType[];
  /** Replacements for standard piece types with the same id. */
  readonly replacedPieceTypes?: readonly PieceType[];
  readonly setup?: (context: SetupContext) => GameSetup;
  /** Action kinds added to move, ability and pass, such as drops. */
  readonly actions?: readonly ActionType[];
  /** `off` for modes where little material can still win. */
  readonly insufficientMaterial?: 'automatic' | 'off';
  /** Rules that replace or extend the standard ones. */
  readonly rules?: ModeRules;
  /** Objectives checked before the standard ones. */
  readonly objectives?: readonly Objective[];
  readonly fiftyMoveRule?: DrawRule;
  readonly threefoldRepetition?: DrawRule;
}

/** Standard chess, or the base for a mode that mostly plays like it. */
export function createStandardMode(options: StandardModeOptions = {}): GameMode {
  const replaced = options.replacedPieceTypes ?? [];
  const objectives: Objective[] = [...(options.objectives ?? []), checkmate, stalemate];
  const drawClaims: DrawClaim[] = [];

  if ((options.insufficientMaterial ?? 'automatic') === 'automatic') {
    objectives.push(insufficientMaterial);
  }

  if ((options.fiftyMoveRule ?? 'automatic') === 'automatic') {
    objectives.push(fiftyMoveRule);
  }

  if ((options.threefoldRepetition ?? 'automatic') === 'automatic') {
    objectives.push(threefoldRepetition);
  }

  if (options.fiftyMoveRule === 'claim') {
    drawClaims.push('fifty-move-rule');
  }

  if (options.threefoldRepetition === 'claim') {
    drawClaims.push('threefold-repetition');
  }

  return defineMode({
    id: options.id ?? 'standard-chess',
    version: options.version ?? '1.0.0',
    displayName: options.displayName ?? 'Standard Chess',
    board: options.board ?? { files: 8, ranks: 8 },
    players: options.players ?? ['white', 'black'],
    pieceTypes: [
      ...standardPieceTypes.map((type) => replaced.find((other) => other.id === type.id) ?? type),
      ...(options.pieceTypes ?? []),
    ],
    objectives,
    rules: { ...standardRules, ...options.rules },
    setup: options.setup ?? (() => createStandardSetup()),
    ...(options.actions === undefined ? {} : { actions: options.actions }),
    ...(drawClaims.length === 0 ? {} : { drawClaims }),
  });
}

export const standardBackRank: readonly string[] = [
  'rook',
  'knight',
  'bishop',
  'queen',
  'king',
  'bishop',
  'knight',
  'rook',
];

export function createStandardSetup(backRank: readonly string[] = standardBackRank): GameSetup {
  return {
    pieces: [...createArmy('white', 1, 2, backRank), ...createArmy('black', 8, 7, backRank)],
    data: {
      castlingRights: {
        black: { kingSide: true, queenSide: true },
        white: { kingSide: true, queenSide: true },
      },
    },
  };
}

function createArmy(
  owner: PlayerId,
  homeRank: number,
  pawnRank: number,
  backRank: readonly string[],
): readonly Piece[] {
  const officers = backRank.map((typeId, index) => ({
    id: `${owner}-${typeId}-${String(index + 1)}`,
    typeId,
    owner,
    position: { file: index + 1, rank: homeRank },
  }));
  const pawns = backRank.map((_, index) => ({
    id: `${owner}-pawn-${String(index + 1)}`,
    typeId: 'pawn',
    owner,
    position: { file: index + 1, rank: pawnRank },
  }));

  return [...officers, ...pawns];
}

export const standardMode: GameMode = createStandardMode();
