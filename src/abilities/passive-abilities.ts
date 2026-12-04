import type { GameState, Piece } from '../core/types.js';
import type { PieceType } from '../pieces/piece-type.js';
import type { AbilityDefinition } from './ability-definition.js';

export function canCaptureTarget(state: GameState, attacker: Piece, targetPiece: Piece): boolean {
  return !getPassiveAbilitySources(state).some(({ source, ability }) => {
    const context = {
      state,
      source,
      ability,
      attacker,
      targetPiece,
    };

    return ability.canCapture?.(context) === false;
  });
}

function getPassiveAbilitySources(
  state: GameState,
): readonly { readonly source: Piece; readonly ability: AbilityDefinition }[] {
  return [...state.pieces].sort(comparePiecesByBoardOrder).flatMap((source) =>
    getPassiveAbilities(state, source).map((ability) => ({
      source,
      ability,
    })),
  );
}

function getPassiveAbilities(state: GameState, source: Piece): readonly AbilityDefinition[] {
  const definition = getPieceType(state, source.typeId);
  if (definition === undefined) {
    return [];
  }

  const behaviorContext = { state, piece: source };
  return (definition.getAbilities?.(behaviorContext) ?? definition.abilities ?? []).filter(
    (ability) => ability.kind === 'passive',
  );
}

function getPieceType(state: GameState, typeId: string): PieceType | undefined {
  return state.pieceTypes?.find((definition) => definition.id === typeId);
}

function comparePiecesByBoardOrder(left: Piece, right: Piece): number {
  return (
    left.position.rank - right.position.rank ||
    left.position.file - right.position.file ||
    left.id.localeCompare(right.id)
  );
}
