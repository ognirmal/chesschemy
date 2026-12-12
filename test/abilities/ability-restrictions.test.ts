import type { PieceType } from '../../src/index.js';
import { chessState } from '../support/chess-state.js';
import type { Coordinate, GameState, Piece, PlayerId } from '../../src/index.js';
import type { AbilityDefinition } from '../../src/abilities/index.js';
import { activateAbility, validateAbility } from '../../src/abilities/index.js';
import type { EffectDefinition } from '../../src/effects/index.js';
import { addTargetStatus, setSourceAbilityCooldown } from '../../src/effects/index.js';
import { definePiece } from '../../src/pieces/index.js';
import { generateLegalMoves, makeMove } from '../../src/rules/index.js';
import { hasAbilityCooldown } from '../../src/statuses/index.js';

/**
 * Rules for how statuses affect abilities, enforced by the engine itself so a
 * custom ability cannot forget them:
 *
 * - `frozen` stops a piece from moving and from using ACTIVE abilities.
 * - `frozen` does NOT stop passive or triggered abilities. Those are not choices
 *   the piece makes, so a frozen Guardian still shields its allies.
 * - A `cooldown:<abilityId>` status blocks that one ability while it lasts. It
 *   applies to active and triggered abilities, never to passive ones.
 */
describe('ability restrictions from statuses', () => {
  const frozen = { statuses: [{ id: 'frozen', duration: 1 }] };

  describe('frozen', () => {
    const blink: AbilityDefinition = {
      id: 'blink',
      kind: 'active',
      displayName: 'Blink',
      consumesTurn: false,
      effects: [],
    };
    const mage = definePiece({ id: 'mage', displayName: 'Mage', abilities: [blink] });

    it('blocks active abilities', () => {
      const state = gameState(
        [
          piece('white-mage', 'mage', 'white', { file: 2, rank: 2 }, frozen),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [mage],
      );
      const input = { pieceId: 'white-mage', abilityId: 'blink' };

      expect(validateAbility(state, input)).toEqual({
        valid: false,
        reason: 'Piece white-mage is frozen.',
      });
      expect(() => activateAbility(state, input)).toThrow('Piece white-mage is frozen.');
    });

    it('allows the same ability once the piece is no longer frozen', () => {
      const state = gameState(
        [
          piece('white-mage', 'mage', 'white', { file: 2, rank: 2 }),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [mage],
      );

      expect(validateAbility(state, { pieceId: 'white-mage', abilityId: 'blink' })).toMatchObject({
        valid: true,
      });
    });

    it('is applied by an ability and then blocks the target', () => {
      const freeze: AbilityDefinition = {
        id: 'freeze',
        kind: 'active',
        displayName: 'Freeze',
        target: { range: 4, occupancy: 'enemy' },
        effects: [addTargetStatus({ id: 'frozen', duration: 1 })],
      };
      const sorcerer = definePiece({
        id: 'sorcerer',
        displayName: 'Sorcerer',
        abilities: [freeze, { ...blink, id: 'counter-blink' }],
      });
      const state = gameState(
        [
          piece('white-sorcerer', 'sorcerer', 'white', { file: 2, rank: 2 }),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-sorcerer', 'sorcerer', 'black', { file: 4, rank: 4 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [sorcerer],
      );

      const nextState = activateAbility(state, {
        pieceId: 'white-sorcerer',
        abilityId: 'freeze',
        target: { file: 4, rank: 4 },
      });

      expect(
        validateAbility(nextState, { pieceId: 'black-sorcerer', abilityId: 'counter-blink' }),
      ).toEqual({ valid: false, reason: 'Piece black-sorcerer is frozen.' });
    });

    it('does not stop passive abilities', () => {
      const pacifism: AbilityDefinition = {
        id: 'pacifism',
        kind: 'passive',
        displayName: 'Pacifism',
        effects: [],
        canCapture: () => false,
      };
      const saint = definePiece({ id: 'saint', displayName: 'Saint', abilities: [pacifism] });
      const state = gameState(
        [
          piece('white-saint', 'saint', 'white', { file: 1, rank: 5 }, frozen),
          piece('white-pawn', 'pawn', 'white', { file: 4, rank: 4 }),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-rook', 'rook', 'black', { file: 4, rank: 8 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [saint],
        'black',
      );

      const captures = generateLegalMoves(state).filter(
        (move) => move.capturePieceId !== undefined,
      );

      expect(captures).toEqual([]);
    });

    it('does not stop triggered abilities', () => {
      const counter = createCounter();
      const watcher = definePiece({
        id: 'watcher',
        displayName: 'Watcher',
        abilities: [watchMoves([counter.effect])],
      });
      const state = gameState(
        [
          piece('white-watcher', 'watcher', 'white', { file: 4, rank: 4 }, frozen),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [watcher],
      );

      makeMove(state, { pieceId: 'white-king', to: { file: 1, rank: 2 } });

      expect(counter.count()).toBe(1);
    });
  });

  describe('cooldown', () => {
    const pulse: AbilityDefinition = {
      id: 'pulse',
      kind: 'active',
      displayName: 'Pulse',
      consumesTurn: false,
      effects: [setSourceAbilityCooldown('pulse', 1)],
    };
    const echo: AbilityDefinition = {
      id: 'echo',
      kind: 'active',
      displayName: 'Echo',
      consumesTurn: false,
      effects: [],
    };
    const mage = definePiece({ id: 'mage', displayName: 'Mage', abilities: [pulse, echo] });
    const state = gameState(
      [
        piece('white-mage', 'mage', 'white', { file: 2, rank: 2 }),
        piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
        piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
      ],
      [mage],
    );

    it('blocks the ability on cooldown without a canActivate predicate', () => {
      const cooled = activateAbility(state, { pieceId: 'white-mage', abilityId: 'pulse' });
      const mageAfter = cooled.pieces.find((candidate) => candidate.id === 'white-mage');

      expect(mageAfter === undefined ? false : hasAbilityCooldown(mageAfter, 'pulse')).toBe(true);
      expect(validateAbility(cooled, { pieceId: 'white-mage', abilityId: 'pulse' })).toEqual({
        valid: false,
        reason: 'Ability pulse is on cooldown.',
      });
      expect(() => activateAbility(cooled, { pieceId: 'white-mage', abilityId: 'pulse' })).toThrow(
        'Ability pulse is on cooldown.',
      );
    });

    it('leaves the piece’s other abilities available', () => {
      const cooled = activateAbility(state, { pieceId: 'white-mage', abilityId: 'pulse' });

      expect(validateAbility(cooled, { pieceId: 'white-mage', abilityId: 'echo' })).toMatchObject({
        valid: true,
      });
    });

    it('ends when the owner finishes a turn', () => {
      const cooled = activateAbility(state, { pieceId: 'white-mage', abilityId: 'pulse' });
      const afterWhite = makeMove(cooled, { pieceId: 'white-king', to: { file: 1, rank: 2 } });
      const afterBlack = makeMove(afterWhite, { pieceId: 'black-king', to: { file: 8, rank: 7 } });

      expect(
        validateAbility(afterBlack, { pieceId: 'white-mage', abilityId: 'pulse' }),
      ).toMatchObject({ valid: true });
    });

    it('also blocks triggered abilities', () => {
      const counter = createCounter();
      const watcher = definePiece({
        id: 'watcher',
        displayName: 'Watcher',
        abilities: [watchMoves([counter.effect, setSourceAbilityCooldown('watch', 1)])],
      });
      let game = gameState(
        [
          piece('white-watcher', 'watcher', 'white', { file: 4, rank: 4 }),
          piece('white-king', 'king', 'white', { file: 1, rank: 1 }),
          piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        ],
        [watcher],
      );
      const counts: number[] = [];

      // A cooldown set during black's move survives until white finishes a turn,
      // so it blocks white's next move. Without it the counts would be 1, 2, 3, 4.
      for (const input of [
        { pieceId: 'white-king', to: { file: 1, rank: 2 } },
        { pieceId: 'black-king', to: { file: 8, rank: 7 } },
        { pieceId: 'white-king', to: { file: 1, rank: 1 } },
        { pieceId: 'black-king', to: { file: 8, rank: 8 } },
      ]) {
        game = makeMove(game, input);
        counts.push(counter.count());
      }

      expect(counts).toEqual([1, 2, 2, 3]);
    });
  });
});

function createCounter(): { readonly effect: EffectDefinition; count(): number } {
  let count = 0;

  return {
    effect: {
      id: 'count',
      description: 'Count how often the ability resolves.',
      apply(context) {
        count += 1;
        return context.state;
      },
    },
    count: () => count,
  };
}

function watchMoves(effects: readonly EffectDefinition[]): AbilityDefinition {
  return {
    id: 'watch',
    kind: 'triggered',
    displayName: 'Watch',
    shouldTrigger: ({ event }) => event?.kind === 'piece:moved',
    effects,
  };
}

function gameState(
  pieces: readonly Piece[],
  pieceTypes: readonly PieceType[] = [],
  activePlayer: PlayerId = 'white',
): GameState {
  return chessState({ pieces, pieceTypes, activePlayer });
}

function piece(
  id: string,
  typeId: string,
  owner: PlayerId,
  position: Coordinate,
  state?: Record<string, unknown>,
): Piece {
  return { id, typeId, owner, position, ...(state === undefined ? {} : { state }) };
}
