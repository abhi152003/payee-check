// PER-181 gate: reads every record setup-names writes, through viem's ENS
// functions and the ENSv2 Universal Resolver. Exits non-zero on any mismatch.
//
//   pnpm --filter @payee-check/scripts check-names

import type { Address } from "viem";
import { normalize } from "viem/ens";
import { deployment, publicClient, walletFor } from "./lib/chain.js";

const ur = deployment.ens.universalResolver;
const expected = {
  vendorAddr: walletFor("TREASURER_PRIVATE_KEY").account.address,
  billingAddr: walletFor("BILLING_AGENT_PRIVATE_KEY").account.address,
  payerAddr: walletFor("PAYER_PRIVATE_KEY").account.address,
};

let failed = 0;
function check(label: string, got: unknown, want: (v: unknown) => boolean) {
  const ok = want(got);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${String(got)}`);
}
const sameAddr = (want: Address) => (v: unknown) => typeof v === "string" && v.toLowerCase() === want.toLowerCase();
const nonEmpty = (v: unknown) => typeof v === "string" && v.length > 0;

const addr = (name: string) =>
  publicClient.getEnsAddress({ name: normalize(name), universalResolverAddress: ur });
const text = (name: string, key: string) =>
  publicClient.getEnsText({ name: normalize(name), key, universalResolverAddress: ur });
const resolverOf = (name: string) =>
  publicClient.getEnsResolver({ name: normalize(name), universalResolverAddress: ur });

const { vendor, billing, payer } = deployment.names;

check(`${vendor} addr`, await addr(vendor), sameAddr(expected.vendorAddr));
check(`${billing} addr`, await addr(billing), sameAddr(expected.billingAddr));
check(`${billing} agent-context`, await text(billing, "agent-context"), nonEmpty);
check(`${billing} agent-endpoint[mcp]`, await text(billing, "agent-endpoint[mcp]"), nonEmpty);
check(`${payer} addr`, await addr(payer), sameAddr(expected.payerAddr));

// The billing subname must not share the vendor's resolver, or roles granted for one cover both.
const [vr, br] = [await resolverOf(vendor), await resolverOf(billing)];
check(`${vendor} resolver`, vr, sameAddr(deployment.resolvers.vendor ?? "0x"));
check(`${billing} resolver`, br, sameAddr(deployment.resolvers.billing ?? "0x"));
check("vendor and billing resolvers differ", vr.toLowerCase() !== br.toLowerCase(), (v) => v === true);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall records resolve");
