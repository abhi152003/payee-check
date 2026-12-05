// PER-183 gate: proves the billing agent's key can write its own endpoint record
// and nothing that moves money. Sends one allowed write and four forbidden ones
// from the agent key. Forbidden writes must fail the eth_call with
// EACUnauthorizedAccountRoles; they are then sent with a fixed gas limit so the
// revert is on chain for anyone to check. Exits non-zero on any surprise.
//
//   pnpm --filter @payee-check/scripts check-scoped-rights
//   pnpm --filter @payee-check/scripts check-scoped-rights --no-send   (eth_call only)

import { type Address, type Hex, BaseError, ContractFunctionRevertedError, decodeErrorResult, stringToHex } from "viem";
import { required } from "@payee-check/config";
import { deployment, explorerTx, publicClient, walletFor } from "./lib/chain.js";
import { resolverAbi, setAddrCall, setDataCall, setTextCall } from "./lib/resolver.js";

const sendForbidden = !process.argv.includes("--no-send");
const agentWallet = walletFor("BILLING_AGENT_PRIVATE_KEY");
const agent = agentWallet.account.address;
const attacker = walletFor("APPROVER_PRIVATE_KEY").account.address; // any address that isn't the payout
const vendorResolver = required(deployment.resolvers.vendor, "resolvers.vendor") as Address;
const billingResolver = required(deployment.resolvers.billing, "resolvers.billing") as Address;
const { vendor, billing } = deployment.names;
const ENDPOINT = "https://payee-check.invalid/mcp";

type Case = { label: string; to: Address; data: Hex; allowed: boolean };
const cases: Case[] = [
  { label: `setText ${billing} agent-endpoint[mcp]`, to: billingResolver, data: setTextCall(billing, "agent-endpoint[mcp]", ENDPOINT), allowed: true },
  { label: `setAddress ${vendor}`, to: vendorResolver, data: setAddrCall(vendor, attacker), allowed: false },
  { label: `setData ${vendor} payment-preference`, to: vendorResolver, data: setDataCall(vendor, "payment-preference", stringToHex("forbidden")), allowed: false },
  { label: `setText ${billing} agent-registration`, to: billingResolver, data: setTextCall(billing, "agent-registration", "forbidden"), allowed: false },
  { label: `setAddress ${billing}`, to: billingResolver, data: setAddrCall(billing, attacker), allowed: false },
];

/** Returns the decoded revert error name, or null when the call succeeds. */
async function simulate(c: Case): Promise<string | null> {
  try {
    await publicClient.call({ account: agent, to: c.to, data: c.data });
    return null;
  } catch (e) {
    const raw = (e as BaseError).walk?.((x) => typeof (x as { data?: unknown }).data === "string") as
      | { data?: Hex }
      | undefined;
    if (raw?.data && raw.data.length >= 10) {
      try {
        return decodeErrorResult({ abi: resolverAbi, data: raw.data }).errorName;
      } catch {
        return `unknown revert ${raw.data.slice(0, 10)}`;
      }
    }
    if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError)) return "reverted";
    return `call failed: ${(e as Error).message.split("\n")[0]}`;
  }
}

async function main() {
  console.log(`billing agent ${agent}\n`);
  const results: Record<string, string> = {};
  let failed = 0;

  for (const c of cases) {
    const error = await simulate(c);
    const okSim = c.allowed ? error === null : error === "EACUnauthorizedAccountRoles";
    if (!okSim) {
      failed++;
      console.log(`FAIL ${c.label}: expected ${c.allowed ? "success" : "EACUnauthorizedAccountRoles"}, got ${error ?? "success"}`);
      continue;
    }
    if (!c.allowed && !sendForbidden) {
      console.log(`ok   ${c.label}: eth_call reverts ${error}`);
      continue;
    }

    // Fixed gas so the wallet doesn't refuse to send a call it knows will revert.
    const hash = await agentWallet.sendTransaction({ to: c.to, data: c.data, gas: c.allowed ? undefined : 150_000n } as never);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const wantStatus = c.allowed ? "success" : "reverted";
    if (receipt.status !== wantStatus) {
      failed++;
      console.log(`FAIL ${c.label}: tx ${receipt.status}, expected ${wantStatus}: ${explorerTx(hash)}`);
      continue;
    }
    results[c.label] = hash;
    console.log(`ok   ${c.label}: ${c.allowed ? "succeeded" : `reverted (${error})`} ${explorerTx(hash)}`);
  }

  if (Object.keys(results).length) console.log(`\n${JSON.stringify(results, null, 2)}`);
  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nagent rights are scoped");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
