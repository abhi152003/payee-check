import { describe, expect, it } from "vitest";
import { type AgentClaim, checkAgentLink, loadRegistrationFile, registrationFile, toDataUri } from "./erc8004.js";
import { pickPayment } from "./pay.js";

const REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
const claim: AgentClaim = { chainId: 11155111, registry: REGISTRY, agentId: 11689n };
const name = "billing.vendor.eth";
const file = registrationFile({ ensName: name, description: "test", claim, mcpEndpoint: "https://x.test/mcp" });

describe("checkAgentLink", () => {
  it("passes when both sides point at each other", () => {
    expect(checkAgentLink({ name, claim, ensRecord: "1", file })).toEqual({ ok: true });
  });

  it("fails without the ENSIP-25 record, whatever the registry says", () => {
    const r = checkAgentLink({ name, claim, ensRecord: null, file });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/no agent-registration record/) });
  });

  it("fails when the registry entry doesn't exist", () => {
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: null })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/registry has no agent #11689/),
    });
  });

  it("fails when the entry names another ENS name", () => {
    const other = registrationFile({ ensName: "billing.attacker.eth", description: "", claim, mcpEndpoint: "" });
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: other })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/claims billing\.attacker\.eth, not billing\.vendor\.eth/),
    });
  });

  it("fails when the entry declares no ENS name", () => {
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: { ...file, services: [] } })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/declares no ENS name/),
    });
  });

  it("fails when the file lists a different registry entry", () => {
    const moved = { ...file, registrations: [{ agentId: 1, agentRegistry: `eip155:1:${REGISTRY}` }] };
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: moved })).toMatchObject({ ok: false });
  });

  it("passes a file with no registrations list (it's a SHOULD in ERC-8004)", () => {
    const { registrations: _, ...bare } = file;
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: bare })).toEqual({ ok: true });
  });

  it("compares names after normalisation", () => {
    expect(checkAgentLink({ name: "Billing.Vendor.eth", claim, ensRecord: "1", file })).toEqual({ ok: true });
  });

  it("passes a load failure through as the reason", () => {
    expect(checkAgentLink({ name, claim, ensRecord: "1", file: "unsupported agentURI scheme: ipfs" })).toEqual({
      ok: false,
      reason: "unsupported agentURI scheme: ipfs",
    });
  });
});

describe("loadRegistrationFile", () => {
  it("round-trips a data URI", async () => {
    expect(await loadRegistrationFile(toDataUri(file))).toEqual(file);
  });

  it("reports schemes it can't read", async () => {
    expect(await loadRegistrationFile("ipfs://Qm")).toBe("unsupported agentURI scheme: ipfs");
    expect(await loadRegistrationFile("")).toBe("agentURI is empty");
  });

  it("reads https with the given fetch", async () => {
    const f = (async () => new Response(JSON.stringify(file))) as unknown as typeof fetch;
    expect(await loadRegistrationFile("https://x.test/agent.json", f)).toEqual(file);
  });
});

describe("pickPayment", () => {
  const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  const pref = [
    { chainId: 11155111, token: USDC },
    { chainId: 11155111, token: null },
  ] as const;

  it("takes the first listed asset the payer holds", () => {
    const r = pickPayment([...pref], [
      { chainId: 11155111, token: null, balance: 10n ** 18n },
      { chainId: 11155111, token: USDC.toLowerCase() as `0x${string}`, balance: 5n },
    ]);
    expect(r).toEqual({ chainId: 11155111, token: USDC, balance: 5n });
  });

  it("skips entries the payer can't cover", () => {
    const r = pickPayment(
      [...pref],
      [
        { chainId: 11155111, token: USDC, balance: 5n },
        { chainId: 11155111, token: null, balance: 10n ** 18n },
      ],
      (p) => (p.token ? 100n : 1n),
    );
    expect(r?.token).toBeNull();
  });

  it("doesn't match the same token on another chain", () => {
    expect(pickPayment([pref[0]], [{ chainId: 1, token: USDC, balance: 5n }])).toBeNull();
  });

  it("returns null when nothing matches", () => {
    expect(pickPayment([...pref], [])).toBeNull();
  });
});
