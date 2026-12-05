import type { Address, Hex } from "viem";

export type ApprovalJson = {
  invoiceId: Hex;
  vendorName: Hex;
  recipient: Address;
  token: Address;
  amount: string;
  expiry: string;
  payer: Address;
};

export type Approval = Omit<ApprovalJson, "amount" | "expiry"> & { amount: bigint; expiry: bigint };

export const toApprovalJson = (a: Approval): ApprovalJson => ({
  ...a,
  amount: a.amount.toString(),
  expiry: a.expiry.toString(),
});

export const fromApprovalJson = (a: ApprovalJson): Approval => ({
  ...a,
  amount: BigInt(a.amount),
  expiry: BigInt(a.expiry),
});

export type InvoiceView = {
  id: string;
  vendor: string;
  issuer: string;
  dueDate: string;
  amount: string;
  token: { symbol: string; address: Address; decimals: number };
  lineItems: { description: string; quantity: number; unitPrice: string }[];
  notes?: string;
  payTo?: string;
};

export type PreparedView = {
  billingName: string;
  vendorName: string;
  agent: { mcpEndpoint: string; context: string; agentId: string; registry: Address; owner: Address | null };
  invoice: InvoiceView;
  payout: Address;
  paymentPreference: { chainId: number; token: Address | null }[] | null;
  conflicts: { field: string; invoiceSays: string; using: string; note: string }[];
  approval: ApprovalJson;
  settlement: Address;
  chainId: number;
  swap: SwapView | null;
};

export type SwapView = {
  tokenIn: Address;
  symbol: string;
  decimals: number;
  quotedIn: string;
  maxAmountIn: string;
  fee: number;
};

export type Refusal = { ok: false; code: string; message: string };

export type PrepareResponse = { ok: true; prepared: PreparedView } | Refusal;

export type Step = { label: string; txHash: Hex };

export type PayResult =
  | { ok: true; txHash: Hex; steps: Step[]; spent?: string }
  | { ok: false; error: string; args: string[]; steps: Step[]; txHash?: Hex };

export type AppConfig = {
  chainId: number;
  billingName: string;
  vendorName: string;
  settlement: Address;
  usdc: Address;
  invoices: string[];
  explorer: string;
};
