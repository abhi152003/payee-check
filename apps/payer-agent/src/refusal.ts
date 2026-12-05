export type RefusalCode =
  | "NOT_A_BILLING_NAME"
  | "AGENT_UNVERIFIED"
  | "AGENT_MISMATCH"
  | "AGENT_UNREACHABLE"
  | "INVOICE_NOT_FOUND"
  | "INVOICE_MALFORMED"
  | "VENDOR_MISMATCH"
  | "WRONG_CHAIN"
  | "TOKEN_NOT_ACCEPTED"
  | "INSUFFICIENT_BALANCE"
  | "ALREADY_PAID"
  | "SWAP_QUOTE_FAILED"
  | "ENS_RECORD";

export class PayerRefusal extends Error {
  constructor(
    readonly code: RefusalCode,
    message: string,
  ) {
    super(message);
    this.name = "PayerRefusal";
  }
}
