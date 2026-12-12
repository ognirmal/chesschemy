import { coordinateKey, isCoordinateInsideBoard, isPlayableSquare } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import { isRandomState } from '../core/random.js';
import type { GameState, Piece } from '../core/types.js';
import type { AbilityDefinition } from '../abilities/ability-definition.js';
import { isImmunePiece } from '../pieces/piece-type.js';
import type { PieceType } from '../pieces/piece-type.js';
import { isJsonObject, validateJsonValue } from './json-values.js';

/** Checks the generic invariants of a state, then the mode's own rules. */
export function validateGameState(state: GameState): void {
  validateBoard(state);
  validateTurnState(state);

  const occupied = new Set<string>();
  const pieceIds = new Set<string>();
  const typeIds = validatePieceTypes(state.mode.pieceTypes);

  for (const piece of state.pieces) {
    if (piece.id.length === 0) {
      throw new ValidationError('Piece id must be a non-empty string.');
    }

    if (pieceIds.has(piece.id)) {
      throw new ValidationError(`Duplicate piece id: ${piece.id}.`);
    }

    pieceIds.add(piece.id);

    if (!typeIds.has(piece.typeId)) {
      throw new ValidationError(`Piece ${piece.id} references unknown type: ${piece.typeId}.`);
    }

    if (!isPlayableSquare(state.board, piece.position)) {
      throw new ValidationError(`Piece ${piece.id} is outside the board.`);
    }

    const key = coordinateKey(piece.position);
    if (occupied.has(key)) {
      throw new ValidationError(`Multiple pieces occupy ${key}.`);
    }

    occupied.add(key);
    validatePieceState(state, piece);
  }

  if (!isJsonObject(state.data)) {
    throw new ValidationError('Game data must be a JSON object.');
  }

  validateJsonValue(state.data, 'Game data');

  if (state.random !== undefined && !isRandomState(state.random)) {
    throw new ValidationError('Game random state needs a 32-bit seed and a draw count.');
  }

  state.mode.rules?.validateState?.(state);

  for (const piece of state.pieces) {
    if (!state.mode.players.includes(piece.owner)) {
      throw new ValidationError(`Piece ${piece.id} has unknown owner: ${piece.owner}.`);
    }
  }
}

function validateBoard(state: GameState): void {
  const { files, ranks, blocked = [] } = state.board;

  if (!Number.isInteger(files) || !Number.isInteger(ranks) || files < 1 || ranks < 1) {
    throw new ValidationError('Board dimensions must be positive.');
  }

  if (blocked.some((square) => !isCoordinateInsideBoard(square, state.board))) {
    throw new ValidationError('Blocked squares must be inside the board.');
  }
}

function validateTurnState(state: GameState): void {
  const { turn } = state;

  if (!Number.isInteger(turn.number) || turn.number < 1) {
    throw new ValidationError('Turn number must be a positive integer.');
  }

  if (!isCount(turn.halfMoveClock)) {
    throw new ValidationError('Turn halfMoveClock must be a non-negative integer.');
  }

  if (!isCount(turn.actionsTaken)) {
    throw new ValidationError('Turn actionsTaken must be a non-negative integer.');
  }

  if (!Object.values(turn.resources).every(isCount)) {
    throw new ValidationError('Turn resources must be non-negative integers.');
  }

  if (
    !state.mode.players.includes(turn.activePlayer) ||
    (state.result.kind === 'active' &&
      state.pieces.length > 0 &&
      !state.pieces.some((piece) => piece.owner === turn.activePlayer))
  ) {
    throw new ValidationError(`Active player has no pieces: ${turn.activePlayer}.`);
  }
}

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

function validatePieceTypes(definitions: readonly PieceType[]): ReadonlySet<string> {
  const typeIds = new Set<string>();

  for (const definition of definitions) {
    if (typeof definition.id !== 'string' || definition.id.length === 0) {
      throw new ValidationError('Piece type id must be a non-empty string.');
    }

    if (typeIds.has(definition.id)) {
      throw new ValidationError(`Duplicate piece type id: ${definition.id}.`);
    }

    if (typeof definition.displayName !== 'string' || definition.displayName.length === 0) {
      throw new ValidationError(`Piece type ${definition.id} must have a non-empty displayName.`);
    }

    validatePieceTypeSetupRank(definition);

    typeIds.add(definition.id);

    for (const ability of definition.abilities ?? []) {
      validateAbilityDefinition(definition, ability);
    }
  }

  return typeIds;
}

function validatePieceTypeSetupRank(definition: PieceType): void {
  if (definition.setupRank === undefined) {
    return;
  }

  if (definition.setupRank === 'backRank' || definition.setupRank === 'frontRank') {
    return;
  }

  if (Number.isInteger(definition.setupRank) && definition.setupRank > 0) {
    return;
  }

  throw new ValidationError(
    `Piece type ${definition.id} setupRank must be "backRank", "frontRank", or a positive integer.`,
  );
}

function validateAbilityDefinition(definition: PieceType, ability: AbilityDefinition): void {
  const abilityId = typeof ability.id === 'string' ? ability.id : String(ability.id);
  const path = `Ability ${abilityId} on piece type ${definition.id}`;

  if (typeof ability.id !== 'string' || ability.id.length === 0) {
    throw new ValidationError(`Ability on piece type ${definition.id} must have a non-empty id.`);
  }

  const abilityKind: unknown = ability.kind;
  if (abilityKind !== 'active' && abilityKind !== 'passive' && abilityKind !== 'triggered') {
    throw new ValidationError(`${path} has invalid kind: ${String(abilityKind)}.`);
  }

  if (typeof ability.displayName !== 'string' || ability.displayName.length === 0) {
    throw new ValidationError(`${path} must have a non-empty displayName.`);
  }

  if (!Array.isArray(ability.effects)) {
    throw new ValidationError(`${path} must have an effects array.`);
  }

  if (
    ability.target?.range !== undefined &&
    (!Number.isFinite(ability.target.range) || ability.target.range < 0)
  ) {
    throw new ValidationError(`${path} target range must be a non-negative number.`);
  }

  if (ability.allowsSelfCheck !== undefined && typeof ability.allowsSelfCheck !== 'boolean') {
    throw new ValidationError(`${path} allowsSelfCheck must be a boolean.`);
  }
}

function validatePieceState(state: GameState, piece: Piece): void {
  if (piece.state === undefined) {
    return;
  }

  if (!isJsonObject(piece.state)) {
    throw new ValidationError(`Piece ${piece.id} state must be a JSON object.`);
  }

  validateJsonValue(piece.state, `Piece ${piece.id} state`);
  validatePieceStatuses(state, piece);
}

function validatePieceStatuses(state: GameState, piece: Piece): void {
  if (piece.state === undefined || !('statuses' in piece.state)) {
    return;
  }

  const statuses = piece.state.statuses;
  if (!Array.isArray(statuses)) {
    throw new ValidationError(`Piece ${piece.id} statuses must be an array.`);
  }

  if (isImmunePiece(state, piece) && statuses.length > 0) {
    throw new ValidationError(`Piece ${piece.id} is immune and cannot have statuses.`);
  }

  statuses.forEach((status, index) => {
    const path = `Piece ${piece.id} status ${String(index)}`;

    if (!isJsonObject(status)) {
      throw new ValidationError(`${path} must be a JSON object.`);
    }

    if (typeof status.id !== 'string' || status.id.length === 0) {
      throw new ValidationError(`${path} must have a non-empty string id.`);
    }

    if (
      'duration' in status &&
      !(
        typeof status.duration === 'number' &&
        Number.isInteger(status.duration) &&
        status.duration > 0
      )
    ) {
      throw new ValidationError(`${path} duration must be a positive integer.`);
    }

    if ('data' in status && !isJsonObject(status.data)) {
      throw new ValidationError(`${path} data must be a JSON object.`);
    }
  });
}
