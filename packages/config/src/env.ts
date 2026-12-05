import { z } from "zod";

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
  VENDOR_AGENT_PORT: z.coerce.number().int().positive().default(3402),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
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

export const PUBLIC_SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";

export const rpcUrlFor = (env: Env) => env.SEPOLIA_RPC_URL ?? PUBLIC_SEPOLIA_RPC;
