import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { loadConfig, requireEnv, type Env } from "@payee-check/config";

const envFile = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const { env, deployment } = loadConfig();

// Public Sepolia RPC when SEPOLIA_RPC_URL isn't set; fine for setup, slow under load.
export const rpcUrl = env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";

export const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

type KeyName = Extract<keyof Env, `${string}_PRIVATE_KEY`>;

export function walletFor(key: KeyName) {
  const account = privateKeyToAccount(requireEnv(env, key) as Hex);
  return createWalletClient({ account, chain: sepolia, transport: http(rpcUrl) });
}

export const explorerTx = (hash: Hex) => `https://sepolia.etherscan.io/tx/${hash}`;
