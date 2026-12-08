import { ValidationError } from '../../src/core/errors.js';
import {
  formatModeIssues,
  modeLimits,
  parseModeDefinition,
  validateModeDefinition,
} from '../../src/content/index.js';
import { cloneSample, sampleDefinition } from './sample-definition.js';

type Mutable = Record<string, unknown>;

function entry(list: unknown, index: number): Mutable {
  const found = (list as Mutable[])[index];
  if (found === undefined) {
    throw new Error(`missing entry ${String(index)}`);
  }

  return found;
}

function pieceType(root: Mutable, index: number): Mutable {
  return entry(root.pieceTypes, index);
}

function ability(root: Mutable, typeIndex: number, abilityIndex: number): Mutable {
  return entry(pieceType(root, typeIndex).abilities, abilityIndex);
}

function setupPiece(root: Mutable, index: number): Mutable {
  return entry((root.setup as Mutable).pieces, index);
}

function issuesOf(input: unknown): readonly { path: string; message: string }[] {
  const result = validateModeDefinition(input);
  return result.valid ? [] : result.issues;
}

describe('validateModeDefinition', () => {
  it('accepts the sample definition and returns an independent copy', () => {
    const input = cloneSample();
    const result = validateModeDefinition(input);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.definition).toEqual(input);
      expect(result.definition).not.toBe(input);
      (input.board as Mutable).files = 99;
      expect(result.definition.board.files).toBe(6);
    }
  });

  it('accepts the smallest valid definition', () => {
    expect(
      validateModeDefinition({
        schemaVersion: 1,
        id: 'tiny',
        version: '0.0.1',
        displayName: 'Tiny',
        board: { files: 1, ranks: 1 },
        pieceTypes: [{ id: 'dot', displayName: 'Dot' }],
        setup: { pieces: [] },
        objectives: [],
      }).valid,
    ).toBe(true);
  });

  it.each([null, undefined, 42, 'text', [], true])('rejects %j without throwing', (input) => {
    expect(validateModeDefinition(input).valid).toBe(false);
  });

  it('rejects data that is not JSON', () => {
    const cyclic = cloneSample();
    cyclic.self = cyclic;
    const withFunction = cloneSample();
    withFunction.pieceTypes = [() => 1];

    expect(issuesOf(cyclic)[0]?.message).toContain('without cycles');
    expect(issuesOf(withFunction).length).toBeGreaterThan(0);
    expect(issuesOf({ ...cloneSample(), version: BigInt(1) })[0]?.message).toContain('JSON');
  });

  it('reports every issue it finds, each with a path', () => {
    const input = cloneSample();
    input.version = '1.0';
    input.extra = true;
    (input.board as Mutable).files = 0;
    const issues = issuesOf(input);

    expect(issues.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(['version', 'extra', 'board.files']),
    );
    expect(formatModeIssues(issues)).toContain('- version:');
  });

  const rejections: readonly (readonly [string, (root: Mutable) => void, string, string])[] = [
    [
      'wrong schema version',
      (r) => (r.schemaVersion = 2),
      'schemaVersion',
      'newer than this engine',
    ],
    ['bad mode id', (r) => (r.id = 'Spell Duel'), 'id', 'lowercase'],
    [
      'reserved status name',
      (r) => (ability(r, 0, 1).effects = [{ type: 'remove-source-status', status: 'constructor' }]),
      'effects[0].status',
      'reserved',
    ],
    ['bad version', (r) => (r.version = 'v1'), 'version', 'version like'],
    ['missing key', (r) => delete r.objectives, 'objectives', 'required'],
    ['board too wide', (r) => ((r.board as Mutable).files = 27), 'board.files', '1 to 26'],
    ['too many squares', (r) => (r.board = { files: 26, ranks: 26 }), 'board', 'more than'],
    [
      'blocked outside board',
      (r) => ((r.board as Mutable).blocked = ['z9']),
      'board.blocked[0]',
      'outside',
    ],
    ['same player twice', (r) => (r.players = ['a', 'a']), 'players', 'different'],
    [
      'setup on blocked square',
      (r) => (setupPiece(r, 0).at = 'c3'),
      'setup.pieces[0].at',
      'blocked',
    ],
    ['setup squares shared', (r) => (setupPiece(r, 1).at = 'a1'), 'setup.pieces[1].at', 'already'],
    [
      'setup unknown type',
      (r) => (setupPiece(r, 0).type = 'dragon'),
      'setup.pieces[0].type',
      'Unknown piece type',
    ],
    [
      'setup unknown owner',
      (r) => (setupPiece(r, 0).owner = 'green'),
      'setup.pieces[0].owner',
      'Must be one of',
    ],
    [
      'setup duplicate id',
      (r) => (setupPiece(r, 0).id = 'sentinel'),
      'setup.pieces',
      'Duplicate piece id',
    ],
    [
      'setup active player',
      (r) => ((r.setup as Mutable).activePlayer = 'green'),
      'setup.activePlayer',
      'Must be one of',
    ],
    [
      'duplicate piece type',
      (r) => (pieceType(r, 1).id = 'mage'),
      'pieceTypes[1].id',
      'Duplicate piece type',
    ],
    [
      'unknown movement',
      (r) => (pieceType(r, 0).movements = [{ type: 'teleport' }]),
      'pieceTypes[0].movements[0].type',
      'Must be one of',
    ],
    [
      'zero offset',
      (r) => (pieceType(r, 4).movements = [{ type: 'leaper', offsets: [[0, 0]] }]),
      'pieceTypes[4].movements[0].offsets[0]',
      '[0, 0]',
    ],
    [
      'offset too far',
      (r) => (pieceType(r, 4).movements = [{ type: 'leaper', offsets: [[26, 1]] }]),
      'offsets[0][0]',
      '-25 to 25',
    ],
    [
      'leaper without shape',
      (r) => (pieceType(r, 4).movements = [{ type: 'leaper' }]),
      'movements[0]',
      'either pattern or offsets',
    ],
    [
      'maxSteps too large',
      (r) => (pieceType(r, 1).movements = [{ type: 'slider', directions: 'all', maxSteps: 99 }]),
      'maxSteps',
      '1 to 26',
    ],
    [
      'pawn plus other movement',
      (r) =>
        (pieceType(r, 3).movements = [
          { type: 'pawn', promotesTo: ['runner'] },
          { type: 'stepper', directions: 'all' },
        ]),
      'pieceTypes[3].movements[0]',
      'cannot be combined',
    ],
    [
      'pawn promotes to unknown',
      (r) => (pieceType(r, 3).movements = [{ type: 'pawn', promotesTo: ['dragon'] }]),
      'promotesTo[0]',
      'Unknown piece type',
    ],
    [
      'unknown effect',
      (r) => (ability(r, 0, 0).effects = [{ type: 'explode' }]),
      'effects[0].type',
      'Must be one of',
    ],
    [
      'unknown key in effect',
      (r) => (ability(r, 1, 0).effects = [{ type: 'remove-target-piece', power: 9 }]),
      'effects[0].power',
      'Unknown key',
    ],
    [
      'too many effects',
      (r) =>
        (ability(r, 1, 0).effects = Array.from({ length: 9 }, () => ({
          type: 'remove-target-piece',
        }))),
      'effects',
      '0 to 8',
    ],
    [
      'target effect without target',
      (r) => (
        (ability(r, 0, 0).target = undefined),
        (ability(r, 0, 0).effects = [{ type: 'remove-target-piece' }])
      ),
      'effects[0].type',
      'Needs a target',
    ],
    [
      'triggered target without targetFrom',
      (r) => delete ability(r, 1, 0).targetFrom,
      'abilities[0].target',
      'needs targetFrom',
    ],
    [
      'targetFrom does not fit event',
      (r) => (ability(r, 1, 0).on = 'piece:moved'),
      'targetFrom',
      'has no such square',
    ],
    [
      'event condition in active ability',
      (r) => (ability(r, 0, 1).when = [{ type: 'event-piece', role: 'subject' }]),
      'when[0]',
      'Only triggered',
    ],
    [
      'capturer on moved event',
      (r) => ((ability(r, 1, 0).on = 'piece:moved'), (ability(r, 1, 0).targetFrom = 'event-to')),
      'role',
      'no capturer',
    ],
    [
      'cost with undeclared resource',
      (r) => (ability(r, 0, 0).cost = { gold: 1 }),
      'cost.gold',
      'not declared',
    ],
    [
      'condition with undeclared resource',
      (r) => (ability(r, 0, 0).when = [{ type: 'has-resource', resource: 'gold' }]),
      'when[0].resource',
      'not declared',
    ],
    [
      'change undeclared resource',
      (r) =>
        (ability(r, 0, 1).effects = [{ type: 'change-resource', resource: 'gold', amount: 1 }]),
      'resource',
      'not declared',
    ],
    [
      'zero resource change',
      (r) =>
        (ability(r, 0, 1).effects = [{ type: 'change-resource', resource: 'mana', amount: 0 }]),
      'amount',
      'Must not be 0',
    ],
    [
      'cooldown for unknown ability',
      (r) =>
        (ability(r, 0, 1).effects = [
          { type: 'set-source-ability-cooldown', ability: 'nope', duration: 1 },
        ]),
      'effects[0].ability',
      'no ability nope',
    ],
    [
      'duplicate ability id',
      (r) => (ability(r, 0, 1).id = 'freeze'),
      'abilities[1].id',
      'Duplicate ability',
    ],
    [
      'conditions nested too deep',
      (r) => {
        let condition: Mutable = { type: 'turn', is: 'own' };
        for (let depth = 0; depth < 5; depth += 1) {
          condition = { type: 'not', condition };
        }

        ability(r, 0, 1).when = [condition];
      },
      'condition',
      'nest at most',
    ],
    [
      'patch with engine key',
      (r) =>
        (ability(r, 0, 1).effects = [{ type: 'update-source-state', patch: { statuses: [] } }]),
      'patch.statuses',
      'reserved',
    ],
    [
      'patch too deep',
      (r) =>
        (ability(r, 0, 1).effects = [
          { type: 'update-source-state', patch: { a: { b: { c: { d: { e: 1 } } } } } },
        ]),
      'patch',
      'deeper',
    ],
    [
      'patch too large',
      (r) =>
        (ability(r, 0, 1).effects = [
          { type: 'update-source-state', patch: { text: 'x'.repeat(3000) } },
        ]),
      'patch.text',
      'too long',
    ],
    [
      'status duration zero',
      (r) =>
        (ability(r, 0, 0).effects = [
          { type: 'add-target-status', status: { id: 'frozen', duration: 0 } },
        ]),
      'duration',
      '1 to 99',
    ],
    ['passive with effects', (r) => (ability(r, 2, 0).effects = []), 'effects', 'Unknown key'],
    [
      'prevention within for self',
      (r) => (ability(r, 2, 0).preventsCapture = { of: 'self', within: 2 }),
      'within',
      'allies',
    ],
    [
      'prevention unknown attacker type',
      (r) => (ability(r, 2, 0).preventsCapture = { of: 'self', by: ['dragon'] }),
      'by[0]',
      'Unknown piece type',
    ],
    [
      'action cost undeclared',
      (r) => ((r.turn as Mutable).actionCosts = { move: { gold: 1 } }),
      'actionCosts.move.gold',
      'not declared',
    ],
    [
      'action cost for ability kind',
      (r) => ((r.turn as Mutable).actionCosts = { ability: { mana: 1 } }),
      'actionCosts.ability',
      'Unknown key',
    ],
    [
      'endsWhenEmpty undeclared',
      (r) => ((r.turn as Mutable).endsWhenEmpty = 'gold'),
      'endsWhenEmpty',
      'not declared',
    ],
    [
      'duplicate objective',
      (r) => (r.objectives = [{ type: 'eliminated' }, { type: 'eliminated' }]),
      'objectives[1].type',
      'twice',
    ],
    [
      'unknown objective',
      (r) => (r.objectives = [{ type: 'vibes' }]),
      'objectives[0].type',
      'Must be one of',
    ],
    [
      'objective square blocked',
      (r) => (r.objectives = [{ type: 'reach-square', squares: ['c3'] }]),
      'squares[0]',
      'blocked',
    ],
    ['chain limit too high', (r) => (r.chainDepthLimit = 65), 'chainDepthLimit', '1 to 64'],
    [
      'control characters in text',
      (r) => (r.displayName = 'bad\u0000name'),
      'displayName',
      'control',
    ],
    [
      'too many piece types',
      (r) =>
        (r.pieceTypes = Array.from({ length: 65 }, (_, index) => ({
          id: `t${String(index)}`.replace(/\d/gu, 'x'),
          displayName: 'T',
        }))),
      'pieceTypes',
      '1 to 64',
    ],
  ];

  it.each(rejections)('rejects: %s', (_name, mutate, path, message) => {
    const input = cloneSample();
    mutate(input);
    const issues = issuesOf(input);

    expect(
      issues.some((issue) => issue.path.includes(path) && issue.message.includes(message)),
      JSON.stringify(issues),
    ).toBe(true);
  });

  it('keeps the limits it documents in one place', () => {
    expect(modeLimits.maxSquares).toBe(400);
    expect(Object.isFrozen(modeLimits)).toBe(false);
    expect(sampleDefinition.board.files * sampleDefinition.board.ranks).toBeLessThanOrEqual(
      modeLimits.maxSquares,
    );
  });
});

describe('parseModeDefinition', () => {
  it('parses valid text', () => {
    expect(parseModeDefinition(JSON.stringify(sampleDefinition)).id).toBe('spellduel');
  });

  it('throws a ValidationError for text that is not JSON', () => {
    expect(() => parseModeDefinition('{nope')).toThrow(ValidationError);
    expect(() => parseModeDefinition('{nope')).toThrow('not valid JSON');
  });

  it('throws with the list of issues', () => {
    const input = cloneSample();
    input.version = 'x';

    expect(() => parseModeDefinition(JSON.stringify(input))).toThrow(
      /- version: Must be a version/u,
    );
  });

  it('refuses text above the size limit before parsing it', () => {
    expect(() => parseModeDefinition(' '.repeat(modeLimits.maxTextBytes + 1))).toThrow(
      'larger than',
    );
  });

  it('rejects prototype keys from text without touching Object.prototype', () => {
    const hostile = JSON.stringify(sampleDefinition).replace(
      '"schemaVersion":1',
      '"schemaVersion":1,"__proto__":{"polluted":true}',
    );
    const result = validateModeDefinition(JSON.parse(hostile));

    expect(result.valid).toBe(false);
    expect(({} as Mutable).polluted).toBeUndefined();
    expect(() => parseModeDefinition(hostile)).toThrow('__proto__');
  });

  it('rejects constructor and prototype keys inside free data', () => {
    const input = cloneSample();
    (input.setup as Mutable).data = JSON.parse('{"constructor":{"prototype":{"x":1}}}');
    const issues = issuesOf(input);

    expect(issues.some((issue) => issue.path === 'setup.data.constructor')).toBe(true);
  });
});
