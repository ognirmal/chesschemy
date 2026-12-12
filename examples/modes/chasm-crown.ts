/**
 * Chasm Crown: a JSON mode, so a server can load it from players without running
 * their code. Two holes split a 7x7 board into three lanes. Wardens shield their
 * neighbours from raiders, and the shade can blink across the chasm.
 */
import { createModeFromDefinition } from 'chesschemy/content';
import type { ModeDefinition, SetupPieceSpec } from 'chesschemy/content';
import type { GameMode } from 'chesschemy/core';

const backRank = ['lancer', 'raider', 'warden', 'monarch', 'shade', 'raider', 'lancer'];
const files = 'abcdefg';

function army(owner: string, home: number, front: number): SetupPieceSpec[] {
  return [
    ...backRank.map((type, index) => ({
      type,
      owner,
      at: `${files.charAt(index)}${String(home)}`,
    })),
    ...['b', 'd', 'f'].map((file) => ({ type: 'footman', owner, at: `${file}${String(front)}` })),
  ];
}

export const chasmCrownDefinition: ModeDefinition = {
  schemaVersion: 1,
  id: 'chasm-crown',
  version: '1.0.0',
  displayName: 'Chasm Crown',
  board: { files: 7, ranks: 7, blocked: ['c4', 'e4'] },
  pieceTypes: [
    {
      id: 'monarch',
      displayName: 'Monarch',
      royal: true,
      tags: ['immune'],
      movements: [{ type: 'stepper', directions: 'all' }],
    },
    {
      id: 'warden',
      displayName: 'Warden',
      movements: [{ type: 'stepper', directions: 'all' }],
      abilities: [
        {
          id: 'aegis',
          kind: 'passive',
          displayName: 'Aegis',
          preventsCapture: { of: 'allies', within: 1, by: ['raider'] },
        },
      ],
    },
    {
      id: 'lancer',
      displayName: 'Lancer',
      movements: [{ type: 'slider', directions: 'orthogonal', maxSteps: 3 }],
    },
    {
      id: 'raider',
      displayName: 'Raider',
      movements: [{ type: 'leaper', pattern: 'knight' }],
    },
    {
      id: 'shade',
      displayName: 'Shade',
      movements: [{ type: 'slider', directions: 'diagonal', maxSteps: 2 }],
      abilities: [
        {
          id: 'blink',
          kind: 'active',
          displayName: 'Blink',
          target: { range: 3, occupancy: 'empty' },
          effects: [
            { type: 'teleport-source-to-target' },
            { type: 'set-source-ability-cooldown', ability: 'blink', duration: 4 },
          ],
        },
      ],
    },
    {
      id: 'footman',
      displayName: 'Footman',
      movements: [{ type: 'stepper', directions: 'all' }],
    },
  ],
  setup: { pieces: [...army('white', 1, 2), ...army('black', 7, 6)] },
  objectives: [
    { type: 'checkmate' },
    { type: 'stalemate' },
    { type: 'threefold-repetition' },
    { type: 'fifty-move-rule' },
  ],
};

export const chasmCrownMode: GameMode = createModeFromDefinition(chasmCrownDefinition);
