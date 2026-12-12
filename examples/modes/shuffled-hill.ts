/**
 * Shuffled Hill: a Chess960 opening with a King of the Hill finish. No memorised
 * openings, and every endgame has a second way to win: walk your king to the centre.
 */
import { parseSquare } from 'chesschemy/core';
import type { GameMode } from 'chesschemy/core';
import { createStandardMode, standardRules } from 'chesschemy/modes';
import { reachSquare } from 'chesschemy/rules';
import { createChess960Setup } from 'chesschemy/variants';

const hill = ['d4', 'e4', 'd5', 'e5'].map(parseSquare);

export const shuffledHillMode: GameMode = createStandardMode({
  id: 'shuffled-hill',
  version: '1.0.0',
  displayName: 'Shuffled Hill',
  setup: ({ random }) => createChess960Setup(random.nextInteger(960)),
  objectives: [reachSquare(hill, (_state, piece) => piece.typeId === 'king')],
  insufficientMaterial: 'off',
  rules: { ...standardRules, canStillWin: () => true },
});
