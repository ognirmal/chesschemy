import { isCoordinateInsideBoard, isSameCoordinate } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import { toCoordinate } from '../core/squares.js';
import type { SquareInput } from '../core/squares.js';
import type { CastlingSide, Coordinate, GameState, Move } from '../core/types.js';
import { findPieceAt } from '../movement/occupancy.js';
import { applyAction, checkActionWindow } from './apply-action.js';
import { toMoveAction } from './apply-move.js';
import { generateLegalMoves } from './legal-move-generation.js';

export interface MoveInput {
  readonly pieceId: string;
  readonly to: SquareInput;
  readonly promotionTypeId?: string;
  readonly castleSide?: CastlingSide;
}

export interface MoveFromSquareInput {
  readonly from: SquareInput;
  readonly to: SquareInput;
  readonly promotionTypeId?: string;
  readonly castleSide?: CastlingSide;
}

export interface MoveOptions {
  readonly promotion?: string;
  readonly promotionTypeId?: string;
  readonly castleSide?: CastlingSide;
}

export type MoveValidationResult =
  | { readonly valid: true; readonly move: Move }
  | { readonly valid: false; readonly reason: string };

interface NormalizedMoveInput extends Omit<MoveInput, 'to'> {
  readonly to: Coordinate;
}

function isMoveMatchIgnoringPromotion(move: Move, input: NormalizedMoveInput): boolean {
  return (
    move.pieceId === input.pieceId &&
    isSameCoordinate(move.to, input.to) &&
    optionalValueMatches(move.castleSide, input.castleSide)
  );
}

export function validateMove(
  state: GameState,
  notationOrInput: string | MoveInput | MoveFromSquareInput,
): MoveValidationResult;
export function validateMove(
  state: GameState,
  from: SquareInput,
  to: SquareInput,
  options?: MoveOptions,
): MoveValidationResult;
export function validateMove(
  state: GameState,
  first: SquareInput | MoveInput | MoveFromSquareInput,
  to?: SquareInput,
  options: MoveOptions = {},
): MoveValidationResult {
  if (isMoveInput(first)) {
    return validatePieceMove(state, first);
  }

  if (isMoveFromSquareInput(first)) {
    return validateSquareMove(state, first);
  }

  if (to !== undefined) {
    return validateSquareMove(state, toMoveFromSquareInput(first, to, options));
  }

  if (typeof first !== 'string') {
    return { valid: false, reason: 'Move notation must be a string.' };
  }

  try {
    return { valid: true, move: parseNotation(state, first) };
  } catch (error) {
    return { valid: false, reason: error instanceof Error ? error.message : 'Move is not legal.' };
  }
}

export function makeMove(
  state: GameState,
  notationOrInput: string | MoveInput | MoveFromSquareInput,
): GameState;
export function makeMove(
  state: GameState,
  from: SquareInput,
  to: SquareInput,
  options?: MoveOptions,
): GameState;
export function makeMove(
  state: GameState,
  first: SquareInput | MoveInput | MoveFromSquareInput,
  to?: SquareInput,
  options: MoveOptions = {},
): GameState {
  const validation =
    isMoveInput(first) || isMoveFromSquareInput(first)
      ? validateMove(state, first)
      : to === undefined
        ? validateMove(state, first as string)
        : validateMove(state, first, to, options);

  if (!validation.valid) {
    throw new ValidationError(validation.reason);
  }

  return applyAction(state, toMoveAction(validation.move));
}

function isMoveInput(value: SquareInput | MoveInput | MoveFromSquareInput): value is MoveInput {
  return typeof value === 'object' && 'pieceId' in value;
}

function isMoveFromSquareInput(
  value: SquareInput | MoveInput | MoveFromSquareInput,
): value is MoveFromSquareInput {
  return typeof value === 'object' && 'from' in value;
}

function validatePieceMove(state: GameState, input: MoveInput): MoveValidationResult {
  const blocked = checkActionWindow(state, { kind: 'move' });
  if (blocked !== undefined) {
    return { valid: false, reason: blocked };
  }

  const playerId = state.turn.awaiting?.player ?? state.turn.activePlayer;

  const piece = state.pieces.find((candidate) => candidate.id === input.pieceId);
  if (piece === undefined) {
    return {
      valid: false,
      reason: `Unknown piece: ${input.pieceId}`,
    };
  }

  if (piece.owner !== playerId) {
    return {
      valid: false,
      reason: `Piece ${input.pieceId} does not belong to the active player.`,
    };
  }

  const to = toOptionalCoordinate(input.to);
  if (to === undefined) {
    return {
      valid: false,
      reason: `Invalid square: ${formatSquareInput(input.to)}`,
    };
  }

  const normalizedInput = {
    ...input,
    to,
  };

  const matches = generateLegalMoves(state, { playerId }).filter((move) =>
    isMoveMatch(move, normalizedInput),
  );
  if (matches.length === 1) {
    const matchedMove = matches[0];
    if (matchedMove === undefined) {
      return {
        valid: false,
        reason: 'Move is not legal.',
      };
    }

    return {
      valid: true,
      move: matchedMove,
    };
  }

  if (matches.length > 1) {
    return {
      valid: false,
      reason: 'Move is ambiguous. Provide a promotion piece.',
    };
  }

  if (normalizedInput.promotionTypeId === undefined) {
    const promotionMatches = generateLegalMoves(state, { playerId }).filter((move) =>
      isMoveMatchIgnoringPromotion(move, normalizedInput),
    );

    if (promotionMatches.length > 1) {
      return {
        valid: false,
        reason: 'Move is ambiguous. Provide a promotion piece.',
      };
    }
  }

  return {
    valid: false,
    reason: 'Move is not legal.',
  };
}

function validateSquareMove(state: GameState, input: MoveFromSquareInput): MoveValidationResult {
  const from = toOptionalCoordinate(input.from);

  if (from === undefined || !isCoordinateInsideBoard(from, state.board)) {
    return {
      valid: false,
      reason: `Invalid square: ${formatSquareInput(input.from)}`,
    };
  }

  const piece = findPieceAt(state.pieces, from);
  if (piece === undefined) {
    return {
      valid: false,
      reason: `No piece at square: ${formatSquareInput(input.from)}`,
    };
  }

  return validatePieceMove(state, {
    pieceId: piece.id,
    to: input.to,
    ...(input.promotionTypeId === undefined ? {} : { promotionTypeId: input.promotionTypeId }),
    ...(input.castleSide === undefined ? {} : { castleSide: input.castleSide }),
  });
}

function isMoveMatch(move: Move, input: NormalizedMoveInput): boolean {
  return (
    move.pieceId === input.pieceId &&
    isSameCoordinate(move.to, input.to) &&
    optionalValueMatches(move.promotionTypeId, input.promotionTypeId) &&
    optionalValueMatches(move.castleSide, input.castleSide)
  );
}

function optionalValueMatches<TValue>(
  moveValue: TValue | undefined,
  inputValue: TValue | undefined,
): boolean {
  if (inputValue !== undefined) {
    return moveValue === inputValue;
  }

  return moveValue === undefined;
}

function toOptionalCoordinate(square: SquareInput): Coordinate | undefined {
  try {
    return toCoordinate(square);
  } catch {
    return undefined;
  }
}

function formatSquareInput(square: SquareInput): string {
  return typeof square === 'string' ? square : `${String(square.file)},${String(square.rank)}`;
}

function toMoveFromSquareInput(
  from: SquareInput,
  to: SquareInput,
  options: MoveOptions,
): MoveFromSquareInput {
  return {
    from,
    to,
    ...(options.promotionTypeId === undefined && options.promotion === undefined
      ? {}
      : { promotionTypeId: options.promotionTypeId ?? options.promotion }),
    ...(options.castleSide === undefined ? {} : { castleSide: options.castleSide }),
  };
}

function parseNotation(state: GameState, notation: string): Move {
  const rules = state.mode.rules;
  if (rules?.parseNotation === undefined) {
    throw new ValidationError(`Mode ${state.mode.id} has no move notation.`);
  }

  return rules.parseNotation(state, notation);
}
