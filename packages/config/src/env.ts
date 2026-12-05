import { z } from "zod";

// Wallet exports often drop the 0x prefix; accept both and normalise.
const privateKey = z.preprocess(
  (v) => (typeof v === "string" && /^[0-9a-fA-F]{64}$/.test(v) ? `0x${v}` : v),
  z.string().regex(/^0x[0-9a-fA-F]{64}$/, "not a private key"),
);

export const envSchema = z.object({
  CHAIN: z.string().default("sepolia"),
  SEPOLIA_RPC_URL: z.string().url().optional(),
  TREASURER_PRIVATE_KEY: privateKey.optional(),
  BILLING_AGENT_PRIVATE_KEY: privateKey.optional(),
  PAYER_PRIVATE_KEY: privateKey.optional(),
  APPROVER_PRIVATE_KEY: privateKey.optional(),
  ETHERSCAN_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Treat empty strings from .env.example as unset.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ""),
  );
  return envSchema.parse(cleaned);
}

export function requireEnv<K extends keyof Env>(env: Env, key: K): NonNullable<Env[K]> {
  const value = env[key];
  if (value === undefined || value === null) {
    throw new Error(`${String(key)} is not set; add it to .env`);
  }
  return value as NonNullable<Env[K]>;
}

/** Public Sepolia endpoint used when SEPOLIA_RPC_URL isn't set; fine for reads, slow under load. */
export const PUBLIC_SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";

export const rpcUrlFor = (env: Env) => env.SEPOLIA_RPC_URL ?? PUBLIC_SEPOLIA_RPC;
