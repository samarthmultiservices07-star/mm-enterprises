export class BooksError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BooksError";
  }
}

export function asBooksError(error: unknown): BooksError {
  if (error instanceof BooksError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/duplicate key|unique constraint|already exists/i.test(message)) {
    if (/mobile/i.test(message)) return new BooksError("A customer with this mobile number already exists.");
    if (/closing/i.test(message)) return new BooksError("This day is already closed.");
    if (/idempotency/i.test(message)) return new BooksError("This submission was already recorded.");
    if (/code/i.test(message)) return new BooksError("That invite code is already in use. Try again.");
    return new BooksError("That record already exists.");
  }
  if (/journal entries are immutable/i.test(message)) {
    return new BooksError("Posted ledger lines cannot be changed.");
  }
  if (/not balanced/i.test(message)) {
    return new BooksError("The journal did not balance, so nothing was posted.");
  }
  console.error("[mm]", error);
  return new BooksError("Could not complete that action. Nothing was posted.");
}
