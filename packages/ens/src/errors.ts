export type EnsErrorCode =
  /** No resolver for the name: unregistered, expired, or never set up. */
  | "NO_RESOLVER"
  /** The resolver exists but the record is unset or empty. */
  | "MISSING_RECORD"
  /** The record is set but can't be parsed. */
  | "MALFORMED_RECORD";

/**
 * Thrown for any ENS read that can't produce a real value. Callers must handle
 * it; the library never substitutes a default (zero address, empty list).
 */
export class EnsError extends Error {
  constructor(
    readonly code: EnsErrorCode,
    readonly ensName: string,
    readonly record: string,
    detail?: string,
  ) {
    super(`${ensName}: ${describe(code, record)}${detail ? ` (${detail})` : ""}`);
    this.name = "EnsError";
  }
}

function describe(code: EnsErrorCode, record: string) {
  switch (code) {
    case "NO_RESOLVER":
      return "no resolver; the name is unregistered or expired";
    case "MISSING_RECORD":
      return `"${record}" is not set`;
    case "MALFORMED_RECORD":
      return `"${record}" is malformed`;
  }
}
