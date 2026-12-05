export type EnsErrorCode =
  | "NO_RESOLVER"
  | "MISSING_RECORD"
  | "MALFORMED_RECORD";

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
