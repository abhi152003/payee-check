import { z } from "zod";

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "not an address")
  .transform((v) => v as `0x${string}`);
const slot = <T extends z.ZodTypeAny>(t: T) => t.nullable();

export const deploymentSchema = z.object({
  chainId: z.number().int().positive(),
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
    weth: slot(address).default(null),
  }),
  uniswap: z
    .object({
      swapRouter02: slot(address),
      quoterV2: slot(address),
      fee: slot(z.number().int().positive()),
    })
    .default({ swapRouter02: null, quoterV2: null, fee: null }),
  contracts: z.object({
    settlement: slot(address),
    settlementFromBlock: slot(z.number().int().nonnegative()),
  }),
});

export type Deployment = z.infer<typeof deploymentSchema>;

export function parseDeployment(json: unknown): Deployment {
  return deploymentSchema.parse(json);
}

export function required<T>(value: T | null | undefined, slotName: string): T {
  if (value === null || value === undefined) {
    throw new Error(`deployment slot "${slotName}" is empty; run the setup step that fills it`);
  }
  return value;
}
