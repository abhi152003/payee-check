// Integration tests against our real Sepolia names. Network required.
//   pnpm --filter @payee-check/ens test:int

import { describe, expect, it } from "vitest";
import { loadConfig } from "@payee-check/config";
import { billingAgentClaim, ensContextFromConfig } from "./context.js";
import { EnsError } from "./errors.js";
import { resolveAgent, resolveVendor, verifyAgent } from "./read.js";

const { env, deployment } = loadConfig({ ...process.env, CHAIN: "sepolia" });
const ctx = ensContextFromConfig(env, deployment);
const { vendor, billing, payer } = deployment.names;
const claim = billingAgentClaim(deployment)!;
const TREASURER = "0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309";

describe("Sepolia", { timeout: 60_000 }, () => {
  it("resolves the vendor's payout and payment preference", async () => {
    const v = await resolveVendor(ctx, vendor);
    expect(v.payout).toBe(TREASURER);
    expect(v.resolver.toLowerCase()).toBe(deployment.resolvers.vendor!.toLowerCase());
    expect(v.paymentPreference).toEqual([
      { chainId: 11155111, token: deployment.tokens.usdc },
      { chainId: 11155111, token: null },
    ]);
  });

  it("reports no payment preference as null, not an empty list", async () => {
    expect((await resolveVendor(ctx, payer)).paymentPreference).toBeNull();
  });

  it("resolves the billing agent and its ENSIP-25 record", async () => {
    const a = await resolveAgent(ctx, billing, [claim, { ...claim, agentId: 1n }]);
    expect(a.mcpEndpoint).toMatch(/^https:\/\//);
    expect(a.context).toMatch(/Billing agent/);
    expect(a.registrations.map((r) => r.attested)).toEqual([true, false]);
  });

  it("verifies the billing agent both ways", async () => {
    const r = await verifyAgent(ctx, billing, claim);
    expect(r).toMatchObject({ ok: true, owner: TREASURER });
  });

  it("rejects the same entry claimed by another of our names", async () => {
    const r = await verifyAgent(ctx, vendor, claim);
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/no agent-registration record/) });
  });

  it("rejects an agent id the name doesn't attest", async () => {
    const r = await verifyAgent(ctx, billing, { ...claim, agentId: 1n });
    expect(r.ok).toBe(false);
  });

  it("throws MISSING_RECORD for an agent record the vendor name lacks", async () => {
    await expect(resolveAgent(ctx, vendor)).rejects.toMatchObject({ code: "MISSING_RECORD", record: "agent-context" });
  });

  it("throws NO_RESOLVER for an unregistered name", async () => {
    const err = await resolveVendor(ctx, "payeecheck-nonexistent-zz9.eth").catch((e) => e);
    expect(err).toBeInstanceOf(EnsError);
    expect(err.code).toBe("NO_RESOLVER");
  });
});
