import { z } from "zod";

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "not an address")
  .transform((v) => v as `0x${string}`);
const slot = <T extends z.ZodTypeAny>(t: T) => t.nullable();

export const deploymentSchema = z.object({
  chainId: z.number().int().positive(),
  // ENSv2 protocol contracts, from docs.ens.domains/learn/deployments
  ens: z.object({
    rootRegistry: address,
    universalResolver: address,
    ethRegistry: address,
    ethRegistrar: address,
    verifiableFactory: address,
    permissionedResolverImpl: address,
    userRegistryImpl: address,
    registrationToken: address,
  }),
  names: z.object({
    vendor: z.string().min(1),
    billing: z.string().min(1),
    payer: z.string().min(1),
  }),
  // Filled in by scripts/setup-names
  resolvers: z.object({
    vendor: slot(address),
    billing: slot(address),
    payer: slot(address),
  }),
  registries: z.object({
    vendor: slot(address),
  }),
  erc8004: z.object({
    registry: slot(address),
    agentId: slot(z.string().min(1)),
  }),
  tokens: z.object({
    usdc: slot(address),
  }),
  contracts: z.object({
    settlement: slot(address),
  }),
});

export type Deployment = z.infer<typeof deploymentSchema>;

export function parseDeployment(json: unknown): Deployment {
  return deploymentSchema.parse(json);
}

/**
 * Returns a value that setup has filled in, or throws naming the missing slot.
 * Use this instead of falling back to a default: an empty slot means a setup
 * step hasn't run yet.
 */
export function required<T>(value: T | null | undefined, slotName: string): T {
  if (value === null || value === undefined) {
    throw new Error(`deployment slot "${slotName}" is empty; run the setup step that fills it`);
  }
  return value;
}
