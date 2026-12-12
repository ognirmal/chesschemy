import { getOpponent } from '../../core/mode.js';
import type {
  CastlingRights,
  CastlingSide,
  GameState,
  Move,
  Piece,
  PlayerId,
} from '../../core/types.js';
import { findPieceAt } from '../../movement/occupancy.js';
import { isRoyalThreatened } from '../../rules/attack-detection.js';
import { hasPieceStatus } from '../../statuses/status-effect.js';
import { getHomeRank, getStandardData } from './standard-data.js';

const sides: readonly CastlingSide[] = ['kingSide', 'queenSide'];

export function generateCastlingMoves(state: GameState, playerId: PlayerId): readonly Move[] {
  const rights = getStandardData(state).castlingRights?.[playerId];
  if (rights === undefined || state.board.files !== 8 || state.board.ranks !== 8) {
    return [];
  }

  return sides.filter((side) => rights[side]).flatMap((side) => castle(state, playerId, side));
}

/** The file the rook of one side starts on. */
export function getCastlingRookFile(
  state: GameState,
  playerId: PlayerId,
  side: CastlingSide,
): number {
  return (
    getStandardData(state).castlingFiles?.[playerId]?.[side] ??
    (side === 'kingSide' ? state.board.files : 1)
  );
}

/** The king a player may castle with: on e1/e8, or anywhere on the home rank in 960. */
export function findCastlingKing(state: GameState, playerId: PlayerId): Piece | undefined {
  const rank = getHomeRank(state, playerId);
  const anyFile = getStandardData(state).castlingFiles?.[playerId] !== undefined;

  return state.pieces.find(
    (piece) =>
      piece.owner === playerId &&
      piece.typeId === 'king' &&
      piece.position.rank === rank &&
      (anyFile || piece.position.file === 5),
  );
}

export function updateCastlingRights(
  state: GameState,
  mover: Piece,
  captured: Piece | undefined,
): Readonly<Record<PlayerId, CastlingRights>> | undefined {
  const current = getStandardData(state).castlingRights;
  if (current === undefined) {
    return undefined;
  }

  const next: Record<PlayerId, CastlingRights> = { ...current };

  for (const piece of [mover, captured]) {
    const rights = piece === undefined ? undefined : next[piece.owner];
    if (piece === undefined || rights === undefined) {
      continue;
    }

    if (piece.typeId === 'king') {
      next[piece.owner] = { kingSide: false, queenSide: false };
      continue;
    }

    if (piece.typeId !== 'rook' || piece.position.rank !== getHomeRank(state, piece.owner)) {
      continue;
    }

    for (const side of sides) {
      if (piece.position.file === getCastlingRookFile(state, piece.owner, side)) {
        next[piece.owner] = { ...(next[piece.owner] ?? rights), [side]: false };
      }
    }
  }

  return next;
}

function castle(state: GameState, playerId: PlayerId, side: CastlingSide): readonly Move[] {
  const king = findCastlingKing(state, playerId);
  if (king === undefined || hasPieceStatus(king, 'frozen')) {
    return [];
  }

  const rank = king.position.rank;
  const rook = findPieceAt(state.pieces, {
    file: getCastlingRookFile(state, playerId, side),
    rank,
  });
  if (rook?.owner !== playerId || rook.typeId !== 'rook' || hasPieceStatus(rook, 'frozen')) {
    return [];
  }

  const kingTo = side === 'kingSide' ? 7 : 3;
  const rookTo = side === 'kingSide' ? 6 : 4;
  const files = [king.position.file, rook.position.file, kingTo, rookTo];

  for (let file = Math.min(...files); file <= Math.max(...files); file += 1) {
    const occupant = findPieceAt(state.pieces, { file, rank });
    if (occupant !== undefined && occupant.id !== king.id && occupant.id !== rook.id) {
      return [];
    }
  }

  const opponent = getOpponent(state, playerId);
  const from = Math.min(king.position.file, kingTo);
  const to = Math.max(king.position.file, kingTo);

  for (let file = from; file <= to; file += 1) {
    if (isRoyalThreatened(state, { file, rank }, opponent)) {
      return [];
    }
  }

  return [
    {
      kind: 'move',
      pieceId: king.id,
      from: king.position,
      to: { file: kingTo, rank },
      castleSide: side,
      companion: { pieceId: rook.id, to: { file: rookTo, rank } },
    },
  ];
}
