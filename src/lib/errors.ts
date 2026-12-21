export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "DIET_VIOLATION"
  | "ALLERGEN_CONFLICT"
  | "RESTAURANT_CLOSED"
  | "CROSS_RESTAURANT_CART"
  | "EMPTY_CART"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_INVALID_OR_EXPIRED"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "CANNOT_CANCEL";

export class TwiggyError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    status = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "TwiggyError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  toJSON() {
    return {
      ok: false,
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}
