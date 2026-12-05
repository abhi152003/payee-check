import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { parseDeployment, parseEnv, required, rpcUrlFor } from "@payee-check/config";
import { InvoiceBook, type VendorDeps, parseInvoiceRecords, settlementStatusReader } from "@payee-check/vendor-agent";
import rawDeployment from "../../../deployments/sepolia.json";
import rawInvoices from "../../vendor-agent/data/invoices.json";

const envFile = resolve(process.cwd(), "../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = parseEnv(process.env);
const deployment = parseDeployment(rawDeployment);
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrlFor(env)) });

export const deps: VendorDeps = {
  book: new InvoiceBook(parseInvoiceRecords(rawInvoices), deployment),
  status: settlementStatusReader(
    client as never,
    required(deployment.contracts.settlement, "contracts.settlement"),
    BigInt(required(deployment.contracts.settlementFromBlock, "contracts.settlementFromBlock")),
  ),
  billingName: deployment.names.billing,
};
