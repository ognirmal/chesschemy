/** A definition that uses most of the vocabulary. Tests copy and break it. */
export const sampleDefinition = {
  schemaVersion: 1,
  id: 'spellduel',
  version: '1.2.0',
  displayName: 'Spellduel',
  board: { files: 6, ranks: 6, blocked: ['c3'] },
  players: ['white', 'black'],
  pieceTypes: [
    {
      id: 'mage',
      displayName: 'Mage',
      tags: ['caster'],
      movements: [{ type: 'stepper', directions: 'all' }],
      abilities: [
        {
          id: 'freeze',
          kind: 'active',
          displayName: 'Freeze',
          cost: { mana: 1 },
          consumesTurn: false,
          target: { range: 4, occupancy: 'enemy' },
          when: [{ type: 'has-resource', resource: 'mana' }],
          effects: [{ type: 'add-target-status', status: { id: 'frozen', duration: 1 } }],
        },
        {
          id: 'focus',
          kind: 'active',
          displayName: 'Focus',
          when: [{ type: 'not', condition: { type: 'source-has-status', status: 'focused' } }],
          effects: [
            { type: 'add-source-status', status: { id: 'focused' } },
            { type: 'set-source-ability-cooldown', ability: 'focus', duration: 2 },
            { type: 'change-resource', resource: 'mana', amount: 1 },
          ],
        },
      ],
    },
    {
      id: 'runner',
      displayName: 'Runner',
      movements: [{ type: 'slider', directions: 'orthogonal', maxSteps: 2 }],
      abilities: [
        {
          id: 'revenge',
          kind: 'triggered',
          displayName: 'Revenge',
          on: 'piece:captured',
          targetFrom: 'event-at',
          target: { range: 0, includeSelf: true, occupancy: 'enemy' },
          when: [
            {
              type: 'all',
              conditions: [
                { type: 'event-piece', role: 'subject', isSource: true },
                { type: 'event-piece', role: 'capturer', owner: 'enemy' },
              ],
            },
          ],
          effects: [{ type: 'remove-target-piece' }],
        },
      ],
    },
    {
      id: 'guard',
      displayName: 'Guard',
      movements: [{ type: 'leaper', pattern: 'knight' }],
      abilities: [
        {
          id: 'shield',
          kind: 'passive',
          displayName: 'Shield',
          preventsCapture: { of: 'allies', within: 1 },
        },
      ],
    },
    {
      id: 'soldier',
      displayName: 'Soldier',
      movements: [{ type: 'pawn', promotesTo: ['runner', 'guard'], doubleStepRanks: [2] }],
    },
    {
      id: 'jumper',
      displayName: 'Jumper',
      movements: [
        {
          type: 'leaper',
          offsets: [
            [2, 0],
            [0, 2],
          ],
        },
      ],
    },
  ],
  setup: {
    activePlayer: 'white',
    pieces: [
      { type: 'mage', owner: 'white', at: 'a1' },
      { type: 'runner', owner: 'white', at: 'b1' },
      { type: 'soldier', owner: 'white', at: 'a5' },
      { type: 'mage', owner: 'black', at: 'f6' },
      { id: 'sentinel', type: 'runner', owner: 'black', at: 'a4' },
    ],
    data: { round: 1 },
  },
  turn: { resources: { mana: 2 }, allowPass: true, actionCosts: { pass: { mana: 1 } } },
  objectives: [{ type: 'eliminated' }, { type: 'reach-square', squares: ['f1'] }],
  chainDepthLimit: 8,
};

export type Sample = typeof sampleDefinition;

export function cloneSample(): Record<string, unknown> {
  const copy: unknown = structuredClone(sampleDefinition);
  return copy as Record<string, unknown>;
}
