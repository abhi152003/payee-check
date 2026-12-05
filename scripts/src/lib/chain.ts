import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import type { EnsContext } from "@payee-check/ens";
import { loadConfig, requireEnv, rpcUrlFor, type Env } from "@payee-check/config";

const envFile = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const { env, deployment } = loadConfig();

export const rpcUrl = rpcUrlFor(env);

export const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

type KeyName = Extract<keyof Env, `${string}_PRIVATE_KEY`>;

export function walletFor(key: KeyName) {
  const account = privateKeyToAccount(requireEnv(env, key) as Hex);
  return createWalletClient({ account, chain: sepolia, transport: http(rpcUrl) });
}

export const explorerTx = (hash: Hex) => `https://sepolia.etherscan.io/tx/${hash}`;

/** EnsContext for @payee-check/ens reads, sharing this client. */
export const ensCtx = { client: publicClient, universalResolver: deployment.ens.universalResolver } as EnsContext;
