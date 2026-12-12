import type { GameEvent } from '../events/game-event.js';
import type { PieceType } from '../pieces/piece-type.js';
import type { RandomGenerator } from './random.js';
import type {
  Action,
  BoardSpec,
  Coordinate,
  GameResult,
  GameState,
  Move,
  Piece,
  PlayerId,
} from './types.js';

export interface ActionContext {
  readonly playerId: PlayerId;
}

export interface Resolution {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export type ValidationResult =
  { readonly valid: true } | { readonly valid: false; readonly reason: string };

/** Defines one kind of action. Move, ability and pass are built in. */
export interface ActionType {
  readonly kind: string;
  readonly cost?: Readonly<Record<string, number>>;
  generate(state: GameState, context: ActionContext): readonly Action[];
  /** Defaults to checking that the action is one of the generated ones. */
  validate?(state: GameState, action: Action, context: ActionContext): ValidationResult;
  apply(state: GameState, action: Action, context: ActionContext): Resolution;
}

export interface TurnPolicy {
  /** Resources the active player receives at the start of each turn. */
  readonly resources?: Readonly<Record<string, number>>;
  readonly allowPass?: boolean;
  startTurn?(state: GameState): GameState;
  afterAction?(state: GameState, action: Action): 'continue' | 'end';
  getCost?(state: GameState, action: Action): Readonly<Record<string, number>> | undefined;
}

/** A rule that can end the game. Objectives run in order; the first result wins. */
export interface Objective {
  readonly id: string;
  check(state: GameState): GameResult | undefined;
}

export interface ModeRules {
  /** Whether a player may never end with a royal piece attacked. Default true. */
  readonly protectsRoyals?: boolean;
  generateExtraMoves?(state: GameState, playerId: PlayerId): readonly Move[];
  /** Narrows the legal moves as a whole, for rules such as forced captures. */
  filterMoves?(state: GameState, moves: readonly Move[], playerId: PlayerId): readonly Move[];
  /** Rejects single moves. `next` is the position after the move. */
  isMoveAllowed?(state: GameState, move: Move, next: GameState): boolean;
  /** Throws when a move may never be applied. */
  validateMove?(state: GameState, move: Move): void;
  /** Returns the mode data after a move. */
  updateData?(state: GameState, move: Move, captured: Piece | undefined): GameState['data'];
  /** Extra consequences of a move, such as explosions. */
  afterMove?(previous: GameState, move: Move, next: GameState): GameState;
  resetsHalfMoveClock?(state: GameState, move: Move, captured: Piece | undefined): boolean;
  getPositionKey?(state: GameState): string;
  parseNotation?(state: GameState, notation: string): Move;
  validateState?(state: GameState): void;
  /**
   * Whether a royal piece standing on `square` would be in check from `byPlayer`.
   * Default: the square is attacked. Used for check detection and castling.
   */
  isRoyalThreatened?(state: GameState, square: Coordinate, byPlayer: PlayerId): boolean;
  /**
   * The squares a player can see. A mode with this rule hides information:
   * player views and events leave out everything outside these squares.
   */
  getVisibleSquares?(state: GameState, playerId: PlayerId): readonly Coordinate[];
  /** Whether the player could still win, so that a timeout against them counts. Default true. */
  canStillWin?(state: GameState, playerId: PlayerId): boolean;
}

/** A draw that a player has to ask for, instead of it ending the game by itself. */
export type DrawClaim = 'fifty-move-rule' | 'threefold-repetition';

export interface GameSetup {
  readonly pieces: readonly Piece[];
  readonly activePlayer?: PlayerId;
  readonly turnNumber?: number;
  readonly halfMoveClock?: number;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface SetupContext {
  /** Draws from the game's seed, for random starting positions. */
  readonly random: RandomGenerator;
}

export interface GameMode {
  readonly id: string;
  readonly version: string;
  /**
   * A hash of the content this mode was built from. Saves record it, so a mode whose
   * content changed without a new version is detected. Modes written in code have none.
   */
  readonly fingerprint?: string;
  readonly displayName: string;
  readonly board: BoardSpec;
  /** The first player moves first and, by convention, advances up the board. */
  readonly players: readonly [PlayerId, PlayerId];
  readonly pieceTypes: readonly PieceType[];
  readonly actions?: readonly ActionType[];
  readonly turn?: TurnPolicy;
  readonly objectives: readonly Objective[];
  readonly rules?: ModeRules;
  /** Longest allowed chain of triggers. Default 16, never above 64. */
  readonly chainDepthLimit?: number;
  /** Draws a player may claim in a match. */
  readonly drawClaims?: readonly DrawClaim[];
  setup(context: SetupContext): GameSetup;
}

export function defineMode(mode: GameMode): GameMode {
  return Object.freeze({ ...mode });
}

export function getOpponent(state: GameState, playerId: PlayerId): PlayerId {
  const [first, second] = state.mode.players;
  return playerId === first ? second : first;
}
