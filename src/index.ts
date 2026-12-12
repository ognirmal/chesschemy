export {
  coordinateKey,
  createGame,
  isCoordinateInsideBoard,
  parseSquare,
  formatSquare,
  isSameCoordinate,
  toCoordinate,
  getActivePlayer,
  ValidationError,
  createCustomGame,
  ChainDepthError,
  defineMode,
  getOpponent,
  isPlayableSquare,
  createRandomState,
  createRandomGenerator,
  drawRandomInteger,
  drawGameRandomInteger,
  shuffleRandomly,
} from './core/index.js';
export type { RandomDraw, RandomGenerator, RandomState } from './core/index.js';
export type * from './core/mode.js';
export type * from './core/types.js';

export * from './abilities/index.js';
export * from './content/index.js';
export * from './effects/index.js';
export * from './events/index.js';
export * from './movement/index.js';
export * from './pieces/index.js';
export * from './replay/index.js';
export {
  createStandardMode,
  createStandardSetup,
  getStandardData,
  ModeLibrary,
  standardMode,
} from './modes/index.js';
export type { DrawRule, StandardData, StandardModeOptions } from './modes/index.js';
export * from './statuses/index.js';
export * from './validation/index.js';
export * from './match/index.js';
export * from './server/index.js';
export * from './variants/index.js';
export * from './views/index.js';

export {
  getActivePlayerPieces,
  getLegalDestinationsForPiece,
  getLegalMovesForPiece,
  getPieceById,
  getPiecesForPlayer,
  isOccupied,
  isOccupiedByOpponent,
  isOccupiedByPlayer,
  getLegalDestinations,
  getLegalMoves,
  getPieceAt,
} from './queries/index.js';

export {
  createTimelineFromPgn,
  formatFen,
  formatPgn,
  formatPgnResult,
  parseFen,
  parsePgn,
  deserializeGame,
  serializeGame,
  SERIALIZATION_VERSION,
  STARTING_FEN,
} from './serialization/index.js';
export type {
  FormatPgnOptions,
  PgnGame,
  PgnResult,
  DeserializeGameOptions,
  SerializableGame,
  SerializedGame,
} from './serialization/index.js';

export {
  formatSan,
  generateLegalMoves,
  getGameOutcome,
  isInCheck,
  isCheckmate,
  isInsufficientMaterial,
  isSquareAttacked,
  isStalemate,
  makeMove,
  parseSan,
  getResult,
  applyAction,
  validateAction,
  getLegalActions,
  checkmate,
  stalemate,
  royalCaptured,
  eliminated,
  reachSquare,
  fiftyMoveRule,
  threefoldRepetition,
  validateMove,
} from './rules/index.js';
