import { isPlayableSquare } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import { getOpponent } from '../core/mode.js';
import { isImmunePiece } from '../pieces/piece-type.js';
import type { AbilityAction, Coordinate, GameState, Piece } from '../core/types.js';
import type { AbilityDefinition } from '../abilities/ability-definition.js';
import type { GameEvent } from '../events/game-event.js';
import { findPieceAt } from '../movement/occupancy.js';
import type { StatusEffect } from '../statuses/status-effect.js';
import {
  getAbilityCooldownStatusId,
  withAddedPieceStatus,
  withRemovedPieceStatus,
} from '../statuses/status-effect.js';

export interface EffectContext {
  readonly state: GameState;
  readonly source: Piece;
  readonly ability: AbilityDefinition;
  readonly action: AbilityAction;
  readonly target?: Coordinate;
  readonly event?: GameEvent;
}

export interface EffectDefinition {
  readonly id: string;
  readonly description: string;
  apply(context: EffectContext): GameState;
}

export interface EffectOptions {
  readonly id?: string;
  readonly description?: string;
}

export function teleportSourceToTarget(options: EffectOptions = {}): EffectDefinition {
  return {
    id: options.id ?? 'teleport-source-to-target',
    description: options.description ?? 'Move the source piece to the target square.',
    apply(context) {
      const target = requireTarget(context);
      if (isImmunePiece(context.state, context.source)) {
        return context.state;
      }

      validateTargetInsideBoard(context.state, target);

      const occupiedPiece = findPieceAt(context.state.pieces, target);
      if (occupiedPiece !== undefined && occupiedPiece.id !== context.source.id) {
        throw new ValidationError(`Cannot teleport to occupied square: ${targetKey(target)}`);
      }

      return {
        ...context.state,
        pieces: context.state.pieces.map((piece) =>
          piece.id === context.source.id ? { ...piece, position: target } : piece,
        ),
      };
    },
  };
}

export function removeSource(options: EffectOptions = {}): EffectDefinition {
  return {
    id: options.id ?? 'remove-source',
    description: options.description ?? 'Remove the source piece from the board.',
    apply(context) {
      if (isImmunePiece(context.state, context.source)) {
        return context.state;
      }

      return {
        ...context.state,
        pieces: context.state.pieces.filter((piece) => piece.id !== context.source.id),
      };
    },
  };
}

export function removeTargetPiece(options: EffectOptions = {}): EffectDefinition {
  return {
    id: options.id ?? 'remove-target-piece',
    description: options.description ?? 'Remove the piece on the target square.',
    apply(context) {
      const target = requireTarget(context);
      const targetPiece = findPieceAt(context.state.pieces, target);

      if (targetPiece === undefined) {
        throw new ValidationError(`No piece exists at target square: ${targetKey(target)}`);
      }

      if (isImmunePiece(context.state, targetPiece)) {
        return context.state;
      }

      return {
        ...context.state,
        pieces: context.state.pieces.filter((piece) => piece.id !== targetPiece.id),
      };
    },
  };
}

export function updateSourceState(
  patch: Readonly<Record<string, unknown>>,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'update-source-state',
    description: options.description ?? 'Merge state into the source piece.',
    apply(context) {
      if (isImmunePiece(context.state, context.source)) {
        return context.state;
      }

      return updatePieceState(context.state, context.source.id, patch);
    },
  };
}

export function updateTargetPieceState(
  patch: Readonly<Record<string, unknown>>,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'update-target-piece-state',
    description: options.description ?? 'Merge state into the target piece.',
    apply(context) {
      const target = requireTarget(context);
      const targetPiece = findPieceAt(context.state.pieces, target);

      if (targetPiece === undefined) {
        throw new ValidationError(`No piece exists at target square: ${targetKey(target)}`);
      }

      if (isImmunePiece(context.state, targetPiece)) {
        return context.state;
      }

      return updatePieceState(context.state, targetPiece.id, patch);
    },
  };
}

export function addSourceStatus(
  status: StatusEffect,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'add-source-status',
    description: options.description ?? 'Add a status to the source piece.',
    apply(context) {
      if (isImmunePiece(context.state, context.source)) {
        return context.state;
      }

      return updatePiece(context.state, context.source.id, (piece) =>
        withAddedPieceStatus(piece, status),
      );
    },
  };
}

export function addTargetStatus(
  status: StatusEffect,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'add-target-status',
    description: options.description ?? 'Add a status to the target piece.',
    apply(context) {
      const targetPiece = requireTargetPiece(context);
      if (isImmunePiece(context.state, targetPiece)) {
        return context.state;
      }

      return updatePiece(context.state, targetPiece.id, (piece) =>
        withAddedPieceStatus(piece, status),
      );
    },
  };
}

export function removeSourceStatus(
  statusId: string,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'remove-source-status',
    description: options.description ?? 'Remove a status from the source piece.',
    apply(context) {
      if (isImmunePiece(context.state, context.source)) {
        return context.state;
      }

      return updatePiece(context.state, context.source.id, (piece) =>
        withRemovedPieceStatus(piece, statusId),
      );
    },
  };
}

export function removeTargetStatus(
  statusId: string,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'remove-target-status',
    description: options.description ?? 'Remove a status from the target piece.',
    apply(context) {
      const targetPiece = requireTargetPiece(context);
      if (isImmunePiece(context.state, targetPiece)) {
        return context.state;
      }

      return updatePiece(context.state, targetPiece.id, (piece) =>
        withRemovedPieceStatus(piece, statusId),
      );
    },
  };
}

export function setSourceAbilityCooldown(
  abilityId: string,
  duration: number,
  options: EffectOptions = {},
): EffectDefinition {
  return addSourceStatus(
    { id: getAbilityCooldownStatusId(abilityId), duration },
    {
      id: options.id ?? 'set-source-ability-cooldown',
      description: options.description ?? 'Set an ability cooldown on the source piece.',
    },
  );
}

/** Lets the opponent of the source answer before play continues. */
export function openReaction(
  reaction: { readonly actionKinds?: readonly string[]; readonly reason: string },
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'open-reaction',
    description: options.description ?? 'Open a reaction window for the opponent.',
    apply({ state, source }) {
      if (state.turn.awaiting !== undefined) {
        throw new ValidationError('A reaction window is already open.');
      }

      const actionKinds = [...new Set([...(reaction.actionKinds ?? ['ability']), 'pass'])];

      return {
        ...state,
        turn: {
          ...state.turn,
          awaiting: {
            player: getOpponent(state, source.owner),
            actionKinds,
            reason: reaction.reason,
          },
        },
      };
    },
  };
}

/** Adds to (or with a negative amount, spends) a resource of the current turn. */
export function changeResource(
  resource: string,
  amount: number,
  options: EffectOptions = {},
): EffectDefinition {
  return {
    id: options.id ?? 'change-resource',
    description: options.description ?? 'Change a turn resource.',
    apply({ state }) {
      const next = (state.turn.resources[resource] ?? 0) + amount;
      if (next < 0) {
        throw new ValidationError(`Not enough ${resource}.`);
      }

      return {
        ...state,
        turn: { ...state.turn, resources: { ...state.turn.resources, [resource]: next } },
      };
    },
  };
}

function updatePieceState(
  state: GameState,
  pieceId: string,
  patch: Readonly<Record<string, unknown>>,
): GameState {
  return {
    ...state,
    pieces: state.pieces.map((piece) =>
      piece.id === pieceId
        ? {
            ...piece,
            state: {
              ...piece.state,
              ...patch,
            },
          }
        : piece,
    ),
  };
}

function updatePiece(
  state: GameState,
  pieceId: string,
  update: (piece: Piece) => Piece,
): GameState {
  return {
    ...state,
    pieces: state.pieces.map((piece) => (piece.id === pieceId ? update(piece) : piece)),
  };
}

function requireTargetPiece(context: EffectContext): Piece {
  const target = requireTarget(context);
  const targetPiece = findPieceAt(context.state.pieces, target);

  if (targetPiece === undefined) {
    throw new ValidationError(`No piece exists at target square: ${targetKey(target)}`);
  }

  return targetPiece;
}

function requireTarget(context: EffectContext): Coordinate {
  if (context.target === undefined) {
    throw new ValidationError(`Ability ${context.ability.id} requires a target.`);
  }

  return context.target;
}

function validateTargetInsideBoard(state: GameState, target: Coordinate): void {
  if (!isPlayableSquare(state.board, target)) {
    throw new ValidationError(`Target is outside the board: ${targetKey(target)}`);
  }
}

function targetKey(target: Coordinate): string {
  return `${String(target.file)},${String(target.rank)}`;
}
