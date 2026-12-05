import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { loadConfig, required, rpcUrlFor } from "@payee-check/config";
import { InvoiceBook } from "./invoices.js";
import { loadInvoiceRecords } from "./load.js";
import { startHttpServer } from "./server.js";
import { settlementStatusReader } from "./status.js";

const envFile = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { env, deployment } = loadConfig();
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrlFor(env)) });
const status = settlementStatusReader(
  client as never,
  required(deployment.contracts.settlement, "contracts.settlement"),
  BigInt(required(deployment.contracts.settlementFromBlock, "contracts.settlementFromBlock")),
);
const book = new InvoiceBook(loadInvoiceRecords(), deployment);

const { url } = await startHttpServer({ book, status, billingName: deployment.names.billing }, env.VENDOR_AGENT_PORT);
console.log(`${deployment.names.billing} MCP server on ${url}`);
console.log(`invoices: ${book.ids().join(", ")}`);
