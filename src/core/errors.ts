export class ChesschemyError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends ChesschemyError {}

/** A chain of triggers grew past the mode's limit. This is a bug in the mode. */
export class ChainDepthError extends ChesschemyError {
  public constructor(
    public readonly limit: number,
    public readonly chain: readonly string[],
  ) {
    super(`Trigger chain exceeded the depth limit of ${String(limit)}: ${chain.join(' -> ')}`);
  }
}
