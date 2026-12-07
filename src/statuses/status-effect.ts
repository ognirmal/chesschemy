import { ValidationError } from '../core/errors.js';
import type { Piece } from '../core/types.js';

export interface StatusEffect {
  readonly id: string;
  readonly duration?: number;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface StatusOptions {
  /** Turns of the owner until the status ends. Default: lasts until removed. */
  readonly duration?: number;
  readonly data?: Readonly<Record<string, unknown>>;
}

/** Builds a status to give to a piece. */
export function createStatus(id: string, options: StatusOptions = {}): StatusEffect {
  if (id.length === 0) {
    throw new ValidationError('Status id must be a non-empty string.');
  }

  if (
    options.duration !== undefined &&
    !(Number.isInteger(options.duration) && options.duration > 0)
  ) {
    throw new ValidationError('Status duration must be a positive integer.');
  }

  return {
    id,
    ...(options.duration === undefined ? {} : { duration: options.duration }),
    ...(options.data === undefined ? {} : { data: options.data }),
  };
}

interface PieceStateWithStatuses {
  readonly statuses?: readonly StatusEffect[];
}

export function getPieceStatuses(piece: Piece): readonly StatusEffect[] {
  const statuses = (piece.state as PieceStateWithStatuses | undefined)?.statuses;
  if (!Array.isArray(statuses)) {
    return [];
  }

  return statuses.filter(isStatusEffect);
}

export function getPieceStatus(piece: Piece, statusId: string): StatusEffect | undefined {
  return getPieceStatuses(piece).find((status) => status.id === statusId);
}

export function hasPieceStatus(piece: Piece, statusId: string): boolean {
  return getPieceStatus(piece, statusId) !== undefined;
}

export function withAddedPieceStatus(piece: Piece, status: StatusEffect): Piece {
  const statuses = getPieceStatuses(piece).filter((candidate) => candidate.id !== status.id);
  return withPieceStatuses(piece, [...statuses, status]);
}

export function withRemovedPieceStatus(piece: Piece, statusId: string): Piece {
  return withPieceStatuses(
    piece,
    getPieceStatuses(piece).filter((status) => status.id !== statusId),
  );
}

export function tickPieceStatuses(piece: Piece): Piece {
  const statuses = getPieceStatuses(piece);
  if (statuses.length === 0) {
    return piece;
  }

  const nextStatuses = statuses.flatMap((status) => {
    if (status.duration === undefined) {
      return [status];
    }

    const nextDuration = status.duration - 1;
    return nextDuration > 0 ? [{ ...status, duration: nextDuration }] : [];
  });

  return withPieceStatuses(piece, nextStatuses);
}

export function getAbilityCooldownStatusId(abilityId: string): string {
  return `cooldown:${abilityId}`;
}

export function hasAbilityCooldown(piece: Piece, abilityId: string): boolean {
  return hasPieceStatus(piece, getAbilityCooldownStatusId(abilityId));
}

function withPieceStatuses(piece: Piece, statuses: readonly StatusEffect[]): Piece {
  const stateWithoutStatuses = Object.fromEntries(
    Object.entries(piece.state ?? {}).filter(([key]) => key !== 'statuses'),
  );

  const nextState =
    statuses.length === 0 ? stateWithoutStatuses : { ...stateWithoutStatuses, statuses };

  if (Object.keys(nextState).length === 0) {
    const { state: _state, ...pieceWithoutState } = piece;
    return pieceWithoutState;
  }

  return { ...piece, state: nextState };
}

function isStatusEffect(value: unknown): value is StatusEffect {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as { readonly id?: unknown; readonly duration?: unknown };
  return (
    typeof candidate.id === 'string' &&
    (candidate.duration === undefined ||
      (typeof candidate.duration === 'number' &&
        Number.isInteger(candidate.duration) &&
        candidate.duration > 0))
  );
}
