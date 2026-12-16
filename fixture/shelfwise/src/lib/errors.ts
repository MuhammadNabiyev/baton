export class NotFoundError extends Error {
  constructor(kind: string, id: string) {
    super(`${kind} not found: ${id}`);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class ValidationError extends Error {
  readonly field: string;

  constructor(field: string, message?: string) {
    super(message ?? `Invalid ${field}`);
    this.name = "ValidationError";
    this.field = field;
  }
}
