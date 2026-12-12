import { readFileSync } from 'node:fs';

import * as chesschemy from '../../src/index.js';

const domainExports = [
  'abilities',
  'content',
  'core',
  'effects',
  'events',
  'match',
  'movement',
  'pieces',
  'modes',
  'queries',
  'replay',
  'rules',
  'serialization',
  'server',
  'statuses',
  'validation',
  'variants',
  'views',
] as const;

describe('public exports', () => {
  it('keeps root package imports compatible for public APIs', () => {
    expect(chesschemy).toHaveProperty('createGame');
    expect(chesschemy).toHaveProperty('createCustomGame');
    expect(chesschemy).toHaveProperty('getActivePlayer');
    expect(chesschemy).toHaveProperty('definePiece');
    expect(chesschemy).toHaveProperty('parseSquare');
    expect(chesschemy).toHaveProperty('formatSquare');
    expect(chesschemy).toHaveProperty('stepper');
    expect(chesschemy).toHaveProperty('teleportSourceToTarget');
    expect(chesschemy).toHaveProperty('addTargetStatus');
    expect(chesschemy).toHaveProperty('activateAbility');
    expect(chesschemy).toHaveProperty('validateAbility');
    expect(chesschemy).toHaveProperty('getPieceAt');
    expect(chesschemy).toHaveProperty('getLegalMoves');
    expect(chesschemy).toHaveProperty('getLegalDestinations');
    expect(chesschemy).toHaveProperty('makeMove');
    expect(chesschemy).toHaveProperty('validateMove');
    expect(chesschemy).toHaveProperty('formatSan');
    expect(chesschemy).toHaveProperty('parseSan');
    expect(chesschemy).toHaveProperty('isInCheck');
    expect(chesschemy).toHaveProperty('getResult');
    expect(chesschemy).toHaveProperty('formatFen');
    expect(chesschemy).toHaveProperty('parseFen');
    expect(chesschemy).toHaveProperty('serializeGame');
    expect(chesschemy).toHaveProperty('deserializeGame');
    expect(chesschemy).toHaveProperty('validateGameState');
    expect(chesschemy).toHaveProperty('createActiveAbility');
    expect(chesschemy).toHaveProperty('createTriggeredAbility');
    expect(chesschemy).toHaveProperty('createCapturePrevention');
    expect(chesschemy).toHaveProperty('allOf');
    expect(chesschemy).toHaveProperty('anyOf');
    expect(chesschemy).toHaveProperty('negate');
    expect(chesschemy).toHaveProperty('hasSourceStatus');
    expect(chesschemy).toHaveProperty('hasResource');
    expect(chesschemy).toHaveProperty('isTurnOf');
    expect(chesschemy).toHaveProperty('matchesEventPiece');
    expect(chesschemy).toHaveProperty('getEventPiece');
    expect(chesschemy).toHaveProperty('getEventSquare');
    expect(chesschemy).toHaveProperty('createStatus');
    expect(chesschemy).toHaveProperty('validateModeDefinition');
    expect(chesschemy).toHaveProperty('parseModeDefinition');
    expect(chesschemy).toHaveProperty('createModeFromDefinition');
    expect(chesschemy).toHaveProperty('modeVocabulary');
  });

  it('does not expose pre-1.0 names from the package root', () => {
    expect(chesschemy).not.toHaveProperty('Game');
    expect(chesschemy).not.toHaveProperty('createVariantGame');
    expect(chesschemy).not.toHaveProperty('useAbility');
    expect(chesschemy).not.toHaveProperty('pieceAt');
    expect(chesschemy).not.toHaveProperty('moves');
    expect(chesschemy).not.toHaveProperty('legalMoves');
    expect(chesschemy).not.toHaveProperty('move');
    expect(chesschemy).not.toHaveProperty('validate');
    expect(chesschemy).not.toHaveProperty('moveSan');
    expect(chesschemy).not.toHaveProperty('isCheck');
    expect(chesschemy).not.toHaveProperty('isKingInCheck');
    expect(chesschemy).not.toHaveProperty('result');
    expect(chesschemy).not.toHaveProperty('turn');
    expect(chesschemy).not.toHaveProperty('fen');
    expect(chesschemy).not.toHaveProperty('fromFen');
    expect(chesschemy).not.toHaveProperty('save');
    expect(chesschemy).not.toHaveProperty('load');
    expect(chesschemy).not.toHaveProperty('serializeFen');
    expect(chesschemy).not.toHaveProperty('deserializeFen');
    expect(chesschemy).not.toHaveProperty('serializeGameState');
    expect(chesschemy).not.toHaveProperty('deserializeGameState');
    expect(chesschemy).not.toHaveProperty('makeMoveFromSquare');
    expect(chesschemy).not.toHaveProperty('validateMoveFromSquare');
  });

  it('does not expose internal engine helpers from the package root', () => {
    expect(chesschemy).not.toHaveProperty('applyMove');
    expect(chesschemy).not.toHaveProperty('getMoveEvents');
    expect(chesschemy).not.toHaveProperty('resolveTriggeredAbilities');
    expect(chesschemy).not.toHaveProperty('generatePseudoLegalMoves');
    expect(chesschemy).not.toHaveProperty('generatePseudoLegalMovesForPiece');
    expect(chesschemy).not.toHaveProperty('generateCastlingMoves');
    expect(chesschemy).not.toHaveProperty('updateCastlingRights');
    expect(chesschemy).not.toHaveProperty('getCastlingRookMove');
    expect(chesschemy).not.toHaveProperty('findPieceAt');
    expect(chesschemy).not.toHaveProperty('offsetCoordinate');
    expect(chesschemy).not.toHaveProperty('isTargetAvailable');
  });

  it('declares root and pattern package exports for public domain barrels', () => {
    const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
      exports: Record<string, unknown>;
    };

    for (const [subpath, directory] of [
      ['.', './dist/'],
      ['./*', './dist/*/'],
    ] as const) {
      expect(packageJson.exports[subpath]).toEqual({
        import: { types: `${directory}index.d.ts`, default: `${directory}index.js` },
        require: { types: `${directory}index.d.cts`, default: `${directory}index.cjs` },
      });
    }

    expect(packageJson.exports['./browser']).toEqual({
      types: './dist/index.d.ts',
      default: './dist/browser/index.js',
    });

    expect(Object.keys(packageJson.exports).sort()).toEqual(['.', './*', './browser']);
  });

  it('builds a domain entry for every documented subpath', () => {
    const tsupConfig = readFileSync('tsup.config.ts', 'utf8');

    for (const domain of domainExports) {
      expect(tsupConfig).toContain(`'${domain}'`);
    }
  });
});
