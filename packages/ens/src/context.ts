import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { type Deployment, type Env, rpcUrlFor } from "@payee-check/config";
import type { AgentClaim } from "./erc8004.js";
import type { EnsContext } from "./read.js";

export function ensContextFromConfig(env: Env, deployment: Deployment): EnsContext {
  return {
    client: createPublicClient({ chain: sepolia, transport: http(rpcUrlFor(env)) }) as EnsContext["client"],
    universalResolver: deployment.ens.universalResolver,
  };
}

export function billingAgentClaim(deployment: Deployment): AgentClaim | null {
  const { registry, agentId } = deployment.erc8004;
  if (!registry || !agentId) return null;
  return { chainId: deployment.chainId, registry, agentId: BigInt(agentId) };
}
