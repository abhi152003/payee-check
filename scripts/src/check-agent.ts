// PER-182 gate: reads back what register-agent wrote and checks both links.
//   ENS -> registry: billing.<vendor> carries agent-registration[<registry>][<id>],
//                    and that registry entry exists and names billing.<vendor>
//   registry -> ENS: the entry's ENS service resolves back to a name with the record
// Also decodes the vendor's payment-preference record. Exits non-zero on any mismatch.
//
//   pnpm --filter @payee-check/scripts check-agent

import { type Address } from "viem";
import { normalize } from "viem/ens";
import { required } from "@payee-check/config";
import { agentRegistrationKey, decodePaymentPreference } from "@payee-check/ens";
import { deployment, publicClient } from "./lib/chain.js";
import { fromDataUri, getEnsData, identityRegistryAbi } from "./lib/agent.js";

const ur = deployment.ens.universalResolver;
const registry = required(deployment.erc8004.registry, "erc8004.registry") as Address;
const agentId = BigInt(required(deployment.erc8004.agentId, "erc8004.agentId"));
const usdc = required(deployment.tokens.usdc, "tokens.usdc");
const { vendor, billing } = deployment.names;

let failed = 0;
function check(label: string, ok: boolean, detail: unknown) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
}
const text = (name: string, key: string) =>
  publicClient.getEnsText({ name: normalize(name), key, universalResolverAddress: ur });

// ENS -> registry
const key = agentRegistrationKey(deployment.chainId, registry, agentId);
check(`${billing} ${key}`, !!(await text(billing, key)), (await text(billing, key)) ?? "missing");

const owner = await publicClient.readContract({ address: registry, abi: identityRegistryAbi, functionName: "ownerOf", args: [agentId] });
check(`agent #${agentId} owner`, true, owner);

const file = fromDataUri(
  await publicClient.readContract({ address: registry, abi: identityRegistryAbi, functionName: "tokenURI", args: [agentId] }),
);
const ensService = file.services.find((s) => s.name === "ENS")?.endpoint;
check("registration file ENS service", ensService === billing, ensService ?? "missing");
const regId = `eip155:${deployment.chainId}:${registry}`.toLowerCase();
check(
  "registration file lists this registry entry",
  file.registrations.some((r) => r.agentRegistry.toLowerCase() === regId && BigInt(r.agentId) === agentId),
  file.registrations,
);

// registry -> ENS: start from the entry only, rebuild the key, resolve it on the claimed name
if (ensService) {
  const back = await text(ensService, agentRegistrationKey(deployment.chainId, registry, agentId));
  check(`registry -> ${ensService} verifies`, !!back, back ?? "missing");
  const mcp = file.services.find((s) => s.name === "MCP")?.endpoint;
  check("MCP endpoint matches ENS record", mcp === (await text(ensService, "agent-endpoint[mcp]")), mcp ?? "missing");
}

// ENSIP-31
const raw = await getEnsData(vendor, "payment-preference");
const prefs = decodePaymentPreference(raw);
console.log(`     ${vendor} payment-preference ${raw}`);
check(
  "payment-preference decodes to Sepolia USDC then Sepolia ETH",
  prefs.length === 2 &&
    prefs[0]!.chainId === deployment.chainId &&
    prefs[0]!.token?.toLowerCase() === usdc.toLowerCase() &&
    prefs[1]!.chainId === deployment.chainId &&
    prefs[1]!.token === null,
  prefs,
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nagent link and payment preference round-trip");
