/** Every bound a JSON mode definition must respect. One place to tune them. */
export const modeLimits = {
  maxTextBytes: 256 * 1024,
  maxBoardSize: 26,
  maxSquares: 400,
  maxBlockedSquares: 400,
  maxSetupPieces: 400,
  maxPieceTypes: 64,
  maxMovements: 8,
  maxAbilities: 8,
  maxEffects: 8,
  maxConditions: 8,
  maxConditionDepth: 4,
  maxDirections: 16,
  maxOffsets: 32,
  maxOffset: 25,
  maxResources: 8,
  maxResourceValue: 99,
  maxTags: 8,
  maxPromotions: 8,
  maxObjectiveSquares: 16,
  maxStringLength: 120,
  maxIdLength: 48,
  maxKeysPerObject: 64,
  maxDataDepth: 4,
  maxDataKeys: 32,
  maxDataBytes: 2048,
  maxChainDepthLimit: 64,
} as const;

/** The format of the JSON this engine reads. Older formats are migrated first. */
export const CURRENT_SCHEMA_VERSION = 1;
