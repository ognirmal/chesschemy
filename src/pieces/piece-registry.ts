import { ValidationError } from '../core/errors.js';
import type { PieceType } from './piece-type.js';

export class PieceRegistry {
  readonly #definitions = new Map<string, PieceType>();

  public register(definition: PieceType): void {
    if (this.#definitions.has(definition.id)) {
      throw new ValidationError(`Piece type already registered: ${definition.id}`);
    }

    this.#definitions.set(definition.id, definition);
  }

  public get(typeId: string): PieceType | undefined {
    return this.#definitions.get(typeId);
  }

  public list(): readonly PieceType[] {
    return [...this.#definitions.values()];
  }
}
