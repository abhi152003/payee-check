import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { type Address, type Hex, createPublicClient, createWalletClient, http } from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { parseDeployment, parseEnv, required, rpcUrlFor } from "@payee-check/config";
import { type EnsContext, billingAgentClaim } from "@payee-check/ens";
import rawDeployment from "../../../../deployments/sepolia.json";
import type { AppConfig } from "../types";

const envFile = resolve(process.cwd(), "../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const env = parseEnv(process.env);
export const deployment = parseDeployment(rawDeployment);
export const rpcUrl = rpcUrlFor(env);
export const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl), pollingInterval: 1_000 });
export const ensCtx = { client: publicClient, universalResolver: deployment.ens.universalResolver } as EnsContext;
export const explorer = "https://sepolia.etherscan.io";

export const settlement = required(deployment.contracts.settlement, "contracts.settlement") as Address;
export const usdc = required(deployment.tokens.usdc, "tokens.usdc") as Address;
export const weth = required(deployment.tokens.weth, "tokens.weth") as Address;
export const quoterV2 = required(deployment.uniswap.quoterV2, "uniswap.quoterV2") as Address;
export const vendorResolver = required(deployment.resolvers.vendor, "resolvers.vendor") as Address;
export const billingResolver = required(deployment.resolvers.billing, "resolvers.billing") as Address;
export const claim = (() => {
  const c = billingAgentClaim(deployment);
  if (!c) throw new Error("deployments file has no erc8004 registry and agentId");
  return c;
})();

type KeyName = "TREASURER_PRIVATE_KEY" | "BILLING_AGENT_PRIVATE_KEY" | "PAYER_PRIVATE_KEY" | "APPROVER_PRIVATE_KEY";

export function keyOf(name: KeyName): Hex {
  const v = env[name];
  if (!v) throw new Error(`${name} is not set on the server`);
  return v as Hex;
}

export const accountOf = (name: KeyName): PrivateKeyAccount => privateKeyToAccount(keyOf(name));

export const walletOf = (account: PrivateKeyAccount) =>
  createWalletClient({ account, chain: sepolia, transport: http(rpcUrl), pollingInterval: 1_000 });

export const appConfig = (): AppConfig => ({
  chainId: deployment.chainId,
  billingName: deployment.names.billing,
  vendorName: deployment.names.vendor,
  settlement,
  usdc,
  invoices: ["INV-001", "INV-002", "INV-003"],
  explorer,
});
