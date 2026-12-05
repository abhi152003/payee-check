// ENS reads for Payee Check. Every function takes an EnsContext so the CLI,
// MCP server and Next.js can share one client. All results are plain objects.

import {
  type Address,
  type Hex,
  type PublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  isAddressEqual,
  parseAbi,
  zeroAddress,
} from "viem";
import { namehash, normalize } from "viem/ens";
import { type AgentClaim, type Verification, checkAgentLink, identityRegistryAbi, loadRegistrationFile } from "./erc8004.js";
import { type PaymentPreference, agentRegistrationKey, decodePaymentPreference } from "./erc7930.js";
import { EnsError } from "./errors.js";
import { dnsEncode } from "./name.js";

export type EnsContext = {
  client: PublicClient;
  universalResolver: Address;
  fetch?: typeof fetch;
};

const urAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes, address)",
  "function findResolver(bytes name) view returns (address resolver, bytes32 node, uint256 offset)",
]);
const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

/** Resolver serving `name`, or NO_RESOLVER. */
export async function resolverOf(ctx: EnsContext, name: string): Promise<Address> {
  const n = normalize(name);
  const [resolver] = await ctx.client.readContract({
    address: ctx.universalResolver,
    abi: urAbi,
    functionName: "findResolver",
    args: [dnsEncode(n)],
  });
  if (isAddressEqual(resolver, zeroAddress)) throw new EnsError("NO_RESOLVER", n, "resolver");
  return resolver;
}

async function text(ctx: EnsContext, name: string, key: string): Promise<string | null> {
  const v = await ctx.client.getEnsText({ name, key, universalResolverAddress: ctx.universalResolver });
  return v ? v : null;
}

/** ENSIP-24 data record, or null when unset. viem has no helper for these yet. */
export async function getEnsData(ctx: EnsContext, name: string, key: string): Promise<Hex | null> {
  const n = normalize(name);
  const call = encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(n), key] });
  const [result] = await ctx.client.readContract({
    address: ctx.universalResolver,
    abi: urAbi,
    functionName: "resolve",
    args: [dnsEncode(n), call],
  });
  const v = decodeFunctionResult({ abi: dataAbi, functionName: "data", data: result });
  return v === "0x" ? null : v;
}

export type Vendor = {
  name: string;
  resolver: Address;
  /** ETH address record (coin type 60): where the vendor is paid. */
  payout: Address;
  /** ENSIP-31 list, or null when the vendor publishes none (which per the spec means no preference). */
  paymentPreference: PaymentPreference[] | null;
};

export async function resolveVendor(ctx: EnsContext, name: string): Promise<Vendor> {
  const n = normalize(name);
  const resolver = await resolverOf(ctx, n);
  const payout = await ctx.client.getEnsAddress({ name: n, universalResolverAddress: ctx.universalResolver });
  if (!payout || isAddressEqual(payout, zeroAddress)) throw new EnsError("MISSING_RECORD", n, "addr");

  const raw = await getEnsData(ctx, n, "payment-preference");
  let paymentPreference: PaymentPreference[] | null = null;
  if (raw !== null) {
    try {
      paymentPreference = decodePaymentPreference(raw);
    } catch (e) {
      throw new EnsError("MALFORMED_RECORD", n, "payment-preference", (e as Error).message);
    }
  }
  return { name: n, resolver, payout, paymentPreference };
}

export type Agent = {
  name: string;
  resolver: Address;
  context: string;
  mcpEndpoint: string;
  /** ENSIP-25 records for each claim checked. Keys can't be listed, so only given claims appear. */
  registrations: { claim: AgentClaim; key: string; attested: boolean }[];
};

export async function resolveAgent(ctx: EnsContext, name: string, claims: AgentClaim[] = []): Promise<Agent> {
  const n = normalize(name);
  const resolver = await resolverOf(ctx, n);
  // Read both, then report the first missing one in a fixed order.
  const [c, m] = await Promise.all([text(ctx, n, "agent-context"), text(ctx, n, "agent-endpoint[mcp]")]);
  if (c === null) throw new EnsError("MISSING_RECORD", n, "agent-context");
  if (m === null) throw new EnsError("MISSING_RECORD", n, "agent-endpoint[mcp]");
  const [context, mcpEndpoint] = [c, m];
  const registrations = await Promise.all(
    claims.map(async (claim) => {
      const key = agentRegistrationKey(claim.chainId, claim.registry, claim.agentId);
      return { claim, key, attested: (await text(ctx, n, key)) !== null };
    }),
  );
  return { name: n, resolver, context, mcpEndpoint, registrations };
}

export type AgentVerification = Verification & { name: string; claim: AgentClaim; owner: Address | null };

/**
 * True only when the ENS name attests the registry entry (ENSIP-25) and the
 * entry names the ENS name back (ERC-8004 registration file). Otherwise a reason.
 */
export async function verifyAgent(ctx: EnsContext, name: string, claim: AgentClaim): Promise<AgentVerification> {
  const n = normalize(name);
  await resolverOf(ctx, n);
  const ensRecord = await text(ctx, n, agentRegistrationKey(claim.chainId, claim.registry, claim.agentId));

  let owner: Address | null = null;
  let file: Awaited<ReturnType<typeof loadRegistrationFile>> | null = null;
  try {
    owner = await ctx.client.readContract({
      address: claim.registry,
      abi: identityRegistryAbi,
      functionName: "ownerOf",
      args: [claim.agentId],
    });
    const uri = await ctx.client.readContract({
      address: claim.registry,
      abi: identityRegistryAbi,
      functionName: "tokenURI",
      args: [claim.agentId],
    });
    file = await loadRegistrationFile(uri, ctx.fetch);
  } catch {
    // ownerOf/tokenURI revert for an unminted id; checkAgentLink reports it.
  }
  return { ...checkAgentLink({ name: n, claim, ensRecord, file }), name: n, claim, owner };
}
