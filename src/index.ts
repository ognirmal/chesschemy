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
} from './core/index.js';
export type * from './core/types.js';

export * from './abilities/index.js';
export * from './effects/index.js';
export * from './events/index.js';
export * from './movement/index.js';
export * from './pieces/index.js';
export * from './presets/index.js';
export * from './statuses/index.js';
export * from './validation/index.js';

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
  formatFen,
  parseFen,
  deserializeGame,
  serializeGame,
  SERIALIZATION_VERSION,
  STARTING_FEN,
} from './serialization/index.js';
export type {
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
  standardRuleset,
  validateMove,
} from './rules/index.js';
