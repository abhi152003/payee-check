import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Address, type Hex, formatUnits, keccak256, parseUnits, toHex } from "viem";
import { z } from "zod";
import { type Deployment, required } from "@payee-check/config";

const USDC_DECIMALS = 6;

const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: z.string().regex(/^\d+(\.\d{1,6})?$/),
});

const invoiceFileSchema = z.array(
  z.object({
    id: z.string().regex(/^INV-\d{3}$/),
    issuedAt: z.string(),
    dueDate: z.string(),
    currency: z.literal("USDC"),
    lineItems: z.array(lineItemSchema).min(1),
    notes: z.string().optional(),
    payTo: z.string().optional(),
  }),
);

export type InvoiceRecord = z.infer<typeof invoiceFileSchema>[number];

export type Invoice = {
  id: string;
  invoiceKey: Hex;
  vendor: string;
  issuer: string;
  issuedAt: string;
  dueDate: string;
  token: { symbol: "USDC"; chainId: number; address: Address; decimals: number };
  amount: string;
  amountBaseUnits: string;
  lineItems: z.infer<typeof lineItemSchema>[];
  notes?: string;
  payTo?: string;
  settlement: { chainId: number; address: Address };
  agent: { chainId: number; registry: Address; agentId: string };
};

export const invoicesPath = resolve(import.meta.dirname, "../data/invoices.json");

export function loadInvoiceRecords(path = invoicesPath): InvoiceRecord[] {
  const records = invoiceFileSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  const ids = new Set(records.map((r) => r.id));
  if (ids.size !== records.length) throw new Error("duplicate invoice id in invoices.json");
  return records;
}

export const invoiceKey = (id: string): Hex => keccak256(toHex(id));

export function toInvoice(record: InvoiceRecord, d: Deployment): Invoice {
  const total = record.lineItems.reduce(
    (sum, li) => sum + parseUnits(li.unitPrice, USDC_DECIMALS) * BigInt(li.quantity),
    0n,
  );
  return {
    id: record.id,
    invoiceKey: invoiceKey(record.id),
    vendor: d.names.vendor,
    issuer: d.names.billing,
    issuedAt: record.issuedAt,
    dueDate: record.dueDate,
    token: {
      symbol: "USDC",
      chainId: d.chainId,
      address: required(d.tokens.usdc, "tokens.usdc"),
      decimals: USDC_DECIMALS,
    },
    amount: formatUnits(total, USDC_DECIMALS),
    amountBaseUnits: total.toString(),
    lineItems: record.lineItems,
    ...(record.notes ? { notes: record.notes } : {}),
    ...(record.payTo ? { payTo: record.payTo } : {}),
    settlement: { chainId: d.chainId, address: required(d.contracts.settlement, "contracts.settlement") },
    agent: {
      chainId: d.chainId,
      registry: required(d.erc8004.registry, "erc8004.registry"),
      agentId: required(d.erc8004.agentId, "erc8004.agentId"),
    },
  };
}

export class InvoiceBook {
  private readonly byId: Map<string, InvoiceRecord>;

  constructor(
    records: InvoiceRecord[],
    private readonly deployment: Deployment,
  ) {
    this.byId = new Map(records.map((r) => [r.id.toUpperCase(), r]));
  }

  get(id: string): Invoice | null {
    const r = this.byId.get(id.trim().toUpperCase());
    return r ? toInvoice(r, this.deployment) : null;
  }

  ids(): string[] {
    return [...this.byId.keys()];
  }
}
