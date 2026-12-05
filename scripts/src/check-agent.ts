// PER-182 gate: reads back what register-agent wrote, through @payee-check/ens.
//   verifyAgent: billing.<vendor> attests the ERC-8004 entry (ENSIP-25) and the
//                entry's registration file names billing.<vendor> back
//   resolveVendor: the vendor's payment-preference decodes to Sepolia USDC, then ETH
// Exits non-zero on any mismatch.
//
//   pnpm --filter @payee-check/scripts check-agent

import { required } from "@payee-check/config";
import { billingAgentClaim, resolveAgent, resolveVendor, verifyAgent } from "@payee-check/ens";
import { deployment, ensCtx } from "./lib/chain.js";

const claim = required(billingAgentClaim(deployment), "erc8004.agentId");
const usdc = required(deployment.tokens.usdc, "tokens.usdc");
const { vendor, billing } = deployment.names;

let failed = 0;
function check(label: string, ok: boolean, detail: unknown) {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail, (_, v) => (typeof v === "bigint" ? v.toString() : v));
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${d}`);
}

const v = await verifyAgent(ensCtx, billing, claim);
check(`verifyAgent ${billing} #${claim.agentId}`, v.ok, v.ok ? `owner ${v.owner}` : v.reason);

const agent = await resolveAgent(ensCtx, billing, [claim]);
check("ENSIP-25 record attested", agent.registrations[0]?.attested === true, agent.registrations[0]?.key ?? "none");
check("agent-endpoint[mcp]", agent.mcpEndpoint.length > 0, agent.mcpEndpoint);

const vend = await resolveVendor(ensCtx, vendor);
const p = vend.paymentPreference ?? [];
check(
  `${vendor} payment-preference is Sepolia USDC then Sepolia ETH`,
  p.length === 2 &&
    p[0]!.chainId === deployment.chainId &&
    p[0]!.token?.toLowerCase() === usdc.toLowerCase() &&
    p[1]!.chainId === deployment.chainId &&
    p[1]!.token === null,
  p,
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nagent link and payment preference round-trip");
