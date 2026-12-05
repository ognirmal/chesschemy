import type { AbilityAction, Action, Coordinate, Piece, PlayerId } from '../core/types.js';

export type GameEvent =
  | { readonly kind: 'action:accepted'; readonly action: Action }
  | { readonly kind: 'ability:used'; readonly action: AbilityAction }
  | {
      readonly kind: 'piece:moved';
      readonly action?: Action;
      readonly piece: Piece;
      readonly from: Coordinate;
      readonly to: Coordinate;
    }
  | {
      readonly kind: 'piece:captured';
      readonly piece: Piece;
      readonly byPiece: Piece;
      readonly at: Coordinate;
    }
  | { readonly kind: 'piece:added'; readonly piece: Piece }
  | { readonly kind: 'piece:removed'; readonly piece: Piece }
  | { readonly kind: 'status:added'; readonly piece: Piece; readonly statusId: string }
  | {
      readonly kind: 'turn:ended';
      readonly previousPlayer: PlayerId;
      readonly nextPlayer: PlayerId;
    };
