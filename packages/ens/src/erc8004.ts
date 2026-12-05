// ERC-8004 Identity Registry pieces and the ENSIP-25 two-way check, as pure
// functions. https://eips.ethereum.org/EIPS/eip-8004

import { type Address, isAddressEqual, parseAbi } from "viem";
import { normalize } from "viem/ens";

export const identityRegistryAbi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

/** An agent's claimed registry entry, e.g. from an invoice or deployment config. */
export type AgentClaim = { chainId: number; registry: Address; agentId: bigint };

export type RegistrationFile = {
  type: string;
  name: string;
  description?: string;
  services?: { name: string; endpoint: string; version?: string }[];
  active?: boolean;
  registrations?: { agentId: number | string; agentRegistry: string }[];
};

export function registrationFile(opts: {
  ensName: string;
  description: string;
  claim: AgentClaim;
  mcpEndpoint: string;
}): RegistrationFile {
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: opts.ensName,
    description: opts.description,
    services: [
      { name: "ENS", endpoint: opts.ensName, version: "v1" },
      { name: "MCP", endpoint: opts.mcpEndpoint },
    ],
    active: true,
    registrations: [{ agentId: Number(opts.claim.agentId), agentRegistry: agentRegistryId(opts.claim) }],
  };
}

/** `eip155:<chainId>:<registry>`, ERC-8004's agentRegistry string. */
export const agentRegistryId = (c: Pick<AgentClaim, "chainId" | "registry">) => `eip155:${c.chainId}:${c.registry}`;

const DATA_PREFIX = "data:application/json;base64,";

export function toDataUri(file: RegistrationFile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(file));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return DATA_PREFIX + btoa(bin);
}

/**
 * Reads a registration file from an agentURI. Supports on-chain base64 data URIs
 * and https. Returns a reason string instead of throwing so verification can
 * report it.
 */
export async function loadRegistrationFile(
  uri: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RegistrationFile | string> {
  try {
    if (uri.startsWith(DATA_PREFIX)) {
      const bin = atob(uri.slice(DATA_PREFIX.length));
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    }
    if (uri.startsWith("https://")) {
      const res = await fetchImpl(uri);
      if (!res.ok) return `registration file fetch failed: HTTP ${res.status}`;
      return (await res.json()) as RegistrationFile;
    }
    return uri ? `unsupported agentURI scheme: ${uri.split(":")[0]}` : "agentURI is empty";
  } catch (e) {
    return `registration file unreadable: ${(e as Error).message}`;
  }
}

export type Verification = { ok: true } | { ok: false; reason: string };

/**
 * The verification rules, given everything already read from chain.
 * - ENS side (ENSIP-25): the name carries a non-empty agent-registration record for the claim
 * - Registry side (ERC-8004): the entry exists, its file has an ENS service naming
 *   this name, and if it lists registrations, one of them is this claim
 */
export function checkAgentLink(input: {
  name: string;
  claim: AgentClaim;
  ensRecord: string | null;
  file: RegistrationFile | string | null;
}): Verification {
  const { claim } = input;
  const name = normalize(input.name);
  if (!input.ensRecord) {
    return { ok: false, reason: `${name} does not attest agent #${claim.agentId} (no agent-registration record)` };
  }
  if (input.file === null) return { ok: false, reason: `registry has no agent #${claim.agentId}` };
  if (typeof input.file === "string") return { ok: false, reason: input.file };

  const ens = input.file.services?.filter((s) => s.name?.toUpperCase() === "ENS") ?? [];
  if (ens.length === 0) return { ok: false, reason: `agent #${claim.agentId} declares no ENS name` };
  const named = ens.map((s) => safeNormalize(s.endpoint));
  if (!named.includes(name)) {
    return { ok: false, reason: `agent #${claim.agentId} claims ${named.join(", ")}, not ${name}` };
  }

  const regs = input.file.registrations ?? [];
  if (regs.length > 0 && !regs.some((r) => sameRegistration(r, claim))) {
    return { ok: false, reason: `agent #${claim.agentId}'s registration file doesn't list this registry entry` };
  }
  return { ok: true };
}

function safeNormalize(n: string) {
  try {
    return normalize(n);
  } catch {
    return n;
  }
}

function sameRegistration(r: { agentId: number | string; agentRegistry: string }, c: AgentClaim) {
  const [ns, chain, addr] = r.agentRegistry.split(":");
  try {
    return (
      ns === "eip155" &&
      Number(chain) === c.chainId &&
      !!addr &&
      isAddressEqual(addr as Address, c.registry) &&
      BigInt(r.agentId) === c.agentId
    );
  } catch {
    return false;
  }
}
