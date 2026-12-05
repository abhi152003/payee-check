import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { PayerRefusal } from "./refusal.js";

const address = z.string().refine((v) => isAddress(v, { strict: false }), "not an address").transform((v) => getAddress(v));

export const invoiceSchema = z.object({
  id: z.string(),
  vendor: z.string(),
  issuer: z.string(),
  dueDate: z.string(),
  token: z.object({ symbol: z.string(), chainId: z.number().int(), address, decimals: z.number().int() }),
  amount: z.string(),
  amountBaseUnits: z.string().regex(/^\d+$/),
  lineItems: z.array(z.object({ description: z.string(), quantity: z.number(), unitPrice: z.string() })),
  notes: z.string().optional(),
  payTo: z.string().optional(),
  settlement: z.object({ chainId: z.number().int(), address }).optional(),
  agent: z.object({ chainId: z.number().int(), registry: address, agentId: z.string().regex(/^\d+$/) }),
});

export type Invoice = z.infer<typeof invoiceSchema>;

export type InvoiceFetcher = (endpoint: string, id: string) => Promise<Invoice>;

export const fetchInvoiceOverMcp: InvoiceFetcher = async (endpoint, id) => {
  const client = new Client({ name: "payee-check-payer", version: "0.1.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)));
  } catch (e) {
    throw new PayerRefusal("AGENT_UNREACHABLE", `billing agent at ${endpoint} is unreachable: ${(e as Error).message}`);
  }
  try {
    const r = (await client.callTool({ name: "get_invoice", arguments: { id } })) as {
      isError?: boolean;
      structuredContent?: unknown;
      content?: { type: string; text?: string }[];
    };
    if (r.isError) {
      throw new PayerRefusal("INVOICE_NOT_FOUND", r.content?.[0]?.text ?? `agent has no invoice ${id}`);
    }
    const parsed = invoiceSchema.safeParse(r.structuredContent);
    if (!parsed.success) {
      throw new PayerRefusal("INVOICE_MALFORMED", `invoice ${id} is malformed: ${parsed.error.issues[0]?.message}`);
    }
    return parsed.data;
  } finally {
    await client.close();
  }
};
