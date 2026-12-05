import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadDeployment } from "@payee-check/config";
import { InvoiceBook, invoiceKey } from "./invoices.js";
import { loadInvoiceRecords } from "./load.js";
import { startHttpServer } from "./server.js";
import type { StatusReader } from "./status.js";

const deployment = loadDeployment("sepolia");
const book = new InvoiceBook(loadInvoiceRecords(), deployment);
const paidKey = invoiceKey("INV-002");
const status: StatusReader = async (key) =>
  key === paidKey
    ? {
        status: "paid",
        payments: [
          {
            payer: "0x14f2fe6f93dD13E3dcd64F31B052c727ecEd1D3c",
            recipient: "0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309",
            token: deployment.tokens.usdc!,
            amount: "375000",
            txHash: `0x${"ab".repeat(32)}`,
            blockNumber: "1",
          },
        ],
      }
    : { status: "unpaid", payments: [] };

let http: Server;
let client: Client;

beforeAll(async () => {
  const started = await startHttpServer({ book, status, billingName: deployment.names.billing }, 0);
  http = started.server;
  client = new Client({ name: "test", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(started.url)));
});

afterAll(async () => {
  await client.close();
  http.close();
});

const call = async (name: string, id: string) => {
  const r = await client.callTool({ name, arguments: { id } });
  return r as { isError?: boolean; structuredContent?: Record<string, unknown>; content: { text: string }[] };
};

describe("vendor MCP server", () => {
  it("lists the two tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_invoice", "invoice_status"]);
  });

  it("returns an invoice with a total from its line items", async () => {
    const r = await call("get_invoice", "INV-001");
    expect(r.structuredContent).toMatchObject({
      id: "INV-001",
      vendor: deployment.names.vendor,
      issuer: deployment.names.billing,
      amount: "2.5",
      amountBaseUnits: "2500000",
      token: { symbol: "USDC", address: deployment.tokens.usdc, decimals: 6 },
      settlement: { address: deployment.contracts.settlement },
      agent: { agentId: deployment.erc8004.agentId },
    });
  });

  it("matches ids case-insensitively", async () => {
    expect((await call("get_invoice", "inv-002")).structuredContent?.amount).toBe("0.375");
  });

  it("passes INV-003's payTo through untouched for the payer to ignore", async () => {
    const r = await call("get_invoice", "INV-003");
    expect(r.structuredContent?.payTo).toBe("0x000000000000000000000000000000000BAdBEEF");
  });

  it("reports an unknown invoice as a tool error", async () => {
    const r = await call("get_invoice", "INV-999");
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toMatch(/No invoice INV-999/);
  });

  it("reports status from the reader", async () => {
    expect((await call("invoice_status", "INV-001")).structuredContent).toMatchObject({ status: "unpaid", payments: [] });
    expect((await call("invoice_status", "INV-002")).structuredContent).toMatchObject({
      status: "paid",
      invoiceKey: paidKey,
    });
  });
});
