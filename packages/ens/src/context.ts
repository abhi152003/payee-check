import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { type Deployment, type Env, rpcUrlFor } from "@payee-check/config";
import type { AgentClaim } from "./erc8004.js";
import type { EnsContext } from "./read.js";

/** Builds an EnsContext from the repo's config: RPC URL from env, contracts from the deployment file. */
export function ensContextFromConfig(env: Env, deployment: Deployment): EnsContext {
  return {
    client: createPublicClient({ chain: sepolia, transport: http(rpcUrlFor(env)) }) as EnsContext["client"],
    universalResolver: deployment.ens.universalResolver,
  };
}

/** The billing agent's registry entry from the deployment file, or null before PER-182 setup has run. */
export function billingAgentClaim(deployment: Deployment): AgentClaim | null {
  const { registry, agentId } = deployment.erc8004;
  if (!registry || !agentId) return null;
  return { chainId: deployment.chainId, registry, agentId: BigInt(agentId) };
}
