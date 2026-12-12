import type { GameMode } from '../core/mode.js';
import type { GameState, Piece } from '../core/types.js';
import { getPieceType } from '../pieces/piece-type.js';

const modesWithPassives = new WeakMap<GameMode, boolean>();

export function canCaptureTarget(state: GameState, attacker: Piece, targetPiece: Piece): boolean {
  if (!mayHavePassives(state.mode)) {
    return true;
  }

  return ![...state.pieces].sort(compareByBoardOrder).some((source) => {
    const type = getPieceType(state, source.typeId);
    const abilities = type?.getAbilities?.({ state, piece: source }) ?? type?.abilities ?? [];

    return abilities.some(
      (ability) =>
        ability.kind === 'passive' &&
        ability.canCapture?.({ state, source, ability, attacker, targetPiece }) === false,
    );
  });
}

function mayHavePassives(mode: GameMode): boolean {
  let result = modesWithPassives.get(mode);
  if (result === undefined) {
    result = mode.pieceTypes.some(
      (type) =>
        type.getAbilities !== undefined ||
        type.abilities?.some((ability) => ability.kind === 'passive') === true,
    );
    modesWithPassives.set(mode, result);
  }

  return result;
}

function compareByBoardOrder(left: Piece, right: Piece): number {
  return (
    left.position.rank - right.position.rank ||
    left.position.file - right.position.file ||
    left.id.localeCompare(right.id)
  );
}
