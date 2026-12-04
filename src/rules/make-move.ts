import type {
  CastlingSide,
  Coordinate,
  GameState,
  GameResult,
  Piece,
  Move,
} from '../core/types.js';
import { isSameCoordinate } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import { isCoordinateInsideBoard } from '../core/coordinates.js';
import { toCoordinate } from '../core/squares.js';
import type { SquareInput } from '../core/squares.js';
import { resolveTriggeredAbilities } from '../events/resolve-triggered-abilities.js';
import { applyMove, getMoveEvents } from './apply-move.js';
import { getGameOutcome } from './game-outcome.js';
import { generateLegalMoves } from './legal-move-generation.js';
import { parseMoveNotation } from './san.js';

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
    return { valid: true, move: parseMoveNotation(state, first) };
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

  return applyValidatedMove(state, validation.move);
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
  if (state.result.kind !== 'active') {
    return {
      valid: false,
      reason: 'Cannot move after the game has ended.',
    };
  }

  const piece = state.pieces.find((candidate) => candidate.id === input.pieceId);
  if (piece === undefined) {
    return {
      valid: false,
      reason: `Unknown piece: ${input.pieceId}`,
    };
  }

  if (piece.owner !== state.turn.activePlayer) {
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

  const matches = generateLegalMoves(state).filter((move) => isMoveMatch(move, normalizedInput));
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
    const promotionMatches = generateLegalMoves(state).filter((move) =>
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

  const piece = findPieceAt(state, from);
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

function findPieceAt(state: GameState, coordinate: Coordinate): Piece | undefined {
  return state.pieces.find((piece) => isSameCoordinate(piece.position, coordinate));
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

function applyValidatedMove(state: GameState, move: Move): GameState {
  const movedState = applyMove(state, move);
  return withUpdatedStatus(resolveTriggeredAbilities(movedState, getMoveEvents(state, move)));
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

function withUpdatedStatus(state: GameState): GameState {
  return {
    ...state,
    result: getStatusFromOutcome(state),
  };
}

function getStatusFromOutcome(state: GameState): GameResult {
  const outcome = getGameOutcome(state);

  switch (outcome.kind) {
    case 'active':
      return { kind: 'active' };
    case 'checkmate':
      return {
        kind: 'won',
        winner: outcome.winner,
        reason: 'checkmate',
      };
    case 'stalemate':
      return {
        kind: 'draw',
        reason: 'stalemate',
      };
    case 'insufficientMaterial':
      return {
        kind: 'draw',
        reason: 'insufficient-material',
      };
  }
}
