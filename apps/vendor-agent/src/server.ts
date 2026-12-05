import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { InvoiceBook } from "./invoices.js";
import type { StatusReader } from "./status.js";

export type VendorDeps = { book: InvoiceBook; status: StatusReader; billingName: string };

const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  structuredContent: value as Record<string, unknown>,
});

const notFound = (id: string, book: InvoiceBook) => ({
  isError: true,
  content: [{ type: "text" as const, text: `No invoice ${id}. Known invoices: ${book.ids().join(", ")}` }],
});

export function createVendorMcpServer({ book, status, billingName }: VendorDeps): McpServer {
  const server = new McpServer({ name: billingName, version: "0.1.0" });

  server.registerTool(
    "get_invoice",
    {
      title: "Get invoice",
      description: `Returns an invoice issued by ${billingName}: amount, token, due date and line items. Payment goes to whatever the vendor's ENS name resolves to, never to an address in the invoice body.`,
      inputSchema: { id: z.string().describe("Invoice ID, e.g. INV-001") },
    },
    async ({ id }) => {
      const invoice = book.get(id);
      return invoice ? json(invoice) : notFound(id, book);
    },
  );

  server.registerTool(
    "invoice_status",
    {
      title: "Invoice status",
      description: "Whether an invoice is paid, read from the settlement contract's Settled events on chain.",
      inputSchema: { id: z.string().describe("Invoice ID, e.g. INV-001") },
    },
    async ({ id }) => {
      const invoice = book.get(id);
      if (!invoice) return notFound(id, book);
      const s = await status(invoice.invoiceKey);
      return json({ id: invoice.id, invoiceKey: invoice.invoiceKey, ...s });
    },
  );

  return server;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

export function startHttpServer(deps: VendorDeps, port: number): Promise<{ server: Server; url: string }> {
  const http = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path === "/health") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, agent: deps.billingName }));
      return;
    }
    if (path !== "/mcp") {
      res.writeHead(404).end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { allow: "POST" }).end();
      return;
    }
    try {
      const body = await readJson(req);
      const mcp = createVendorMcpServer(deps);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void mcp.close();
      });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(400, { "content-type": "application/json" }).end(
          JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: (e as Error).message }, id: null }),
        );
      }
    }
  });
  return new Promise((ok) =>
    http.listen(port, () => {
      const { port: bound } = http.address() as AddressInfo;
      ok({ server: http, url: `http://localhost:${bound}/mcp` });
    }),
  );
}
