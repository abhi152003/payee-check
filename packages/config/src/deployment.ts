import { z } from "zod";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "not an address");
const slot = <T extends z.ZodTypeAny>(t: T) => t.nullable();

export const deploymentSchema = z.object({
  chainId: z.number().int().positive(),
  ens: z.object({
    rootRegistry: address,
    universalResolver: address,
  }),
  names: z.object({
    vendor: slot(z.string().min(1)),
    billing: slot(z.string().min(1)),
    payer: slot(z.string().min(1)),
  }),
  resolvers: z.object({
    vendor: slot(address),
    billing: slot(address),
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
