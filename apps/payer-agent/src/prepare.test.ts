import { type Address, getAddress, keccak256, toHex } from "viem";
import { describe, expect, it } from "vitest";
import type { Agent, AgentVerification, Vendor } from "@payee-check/ens";
import type { Invoice } from "./invoice.js";
import { type PrepareDeps, prepare } from "./prepare.js";
import { PayerRefusal } from "./refusal.js";

const USDC = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const OTHER = getAddress("0x00000000000000000000000000000000000000aa");
const PAYOUT = getAddress("0x00000000000000000000000000000000000000b0");
const PAYER = getAddress("0x00000000000000000000000000000000000000c0");
const SETTLEMENT = getAddress("0xDf81b725F0022990490B5dDe8EA2D4Af6aD57b58");
const REGISTRY = getAddress("0x8004A818BFB912233c491871b3d84c89A494BD9e");
const BILLING = "billing.payeecheck-vendor.eth";
const VENDOR = "payeecheck-vendor.eth";

function invoice(over: Partial<Invoice> = {}): Invoice {
  return {
    id: "INV-001",
    vendor: VENDOR,
    issuer: BILLING,
    dueDate: "2026-12-31",
    token: { symbol: "USDC", chainId: 11155111, address: USDC, decimals: 6 },
    amount: "2.5",
    amountBaseUnits: "2500000",
    lineItems: [{ description: "x", quantity: 1, unitPrice: "2.5" }],
    agent: { chainId: 11155111, registry: REGISTRY, agentId: "11689" },
    settlement: { chainId: 11155111, address: SETTLEMENT },
    ...over,
  };
}

function deps(over: Partial<PrepareDeps> & { inv?: Invoice; vendor?: Partial<Vendor>; verified?: boolean } = {}) {
  const calls: string[] = [];
  const d: PrepareDeps = {
    resolveAgent: async (name) => {
      calls.push(`agent:${name}`);
      return { name, resolver: OTHER, context: "", mcpEndpoint: "http://agent/mcp", registrations: [] } as Agent;
    },
    verifyAgent: async (name, claim) => {
      calls.push(`verify:${claim.agentId}`);
      return over.verified === false
        ? ({ ok: false, reason: "no ENSIP-25 record", name, claim, owner: null } as AgentVerification)
        : ({ ok: true, name, claim, owner: OTHER } as AgentVerification);
    },
    resolveVendor: async (name) => {
      calls.push(`vendor:${name}`);
      return {
        name,
        resolver: OTHER,
        payout: PAYOUT,
        paymentPreference: [{ chainId: 11155111, token: USDC }],
        ...over.vendor,
      };
    },
    fetchInvoice: async () => {
      calls.push("fetch");
      return over.inv ?? invoice();
    },
    balanceOf: async () => 20_000_000n,
    isPaid: async () => false,
    now: () => 1_000_000,
    ...over,
  };
  return { d, calls };
}

const opts = {
  billingName: BILLING,
  invoiceId: "INV-001",
  claim: { chainId: 11155111, registry: REGISTRY, agentId: 11689n },
  payer: PAYER,
  settlement: SETTLEMENT,
  chainId: 11155111,
};

async function refusal(p: Promise<unknown>): Promise<PayerRefusal> {
  try {
    await p;
  } catch (e) {
    if (e instanceof PayerRefusal) return e;
    throw e;
  }
  throw new Error("expected a refusal");
}

describe("prepare", () => {
  it("builds the approval from ENS, not from the invoice body", async () => {
    const { d, calls } = deps();
    const p = await prepare(d, opts);
    expect(p.approval).toEqual({
      invoiceId: keccak256(toHex("INV-001")),
      vendorName: "0x117061796565636865636b2d76656e646f720365746800",
      recipient: PAYOUT,
      token: USDC,
      amount: 2_500_000n,
      expiry: 1_003_600n,
      payer: PAYER,
    });
    expect(p.conflicts).toEqual([]);
    expect(calls).toEqual([`agent:${BILLING}`, "verify:11689", "fetch", `vendor:${VENDOR}`]);
    expect(p.typedData.domain).toEqual({
      name: "PayeeSettlement",
      version: "1",
      chainId: 11155111,
      verifyingContract: SETTLEMENT,
    });
  });

  it("refuses a name with no vendor parent before any lookup", async () => {
    const { d, calls } = deps();
    const e = await refusal(prepare(d, { ...opts, billingName: VENDOR }));
    expect(e.code).toBe("NOT_A_BILLING_NAME");
    expect(calls).toEqual([]);
  });

  it("refuses when the ENSIP-25 check fails, before fetching any invoice", async () => {
    const { d, calls } = deps({ verified: false });
    const e = await refusal(prepare(d, opts));
    expect(e.code).toBe("AGENT_UNVERIFIED");
    expect(e.message).toContain("no ENSIP-25 record");
    expect(calls).not.toContain("fetch");
  });

  it("refuses an invoice that names a different agent than the one verified", async () => {
    const { d } = deps({ inv: invoice({ agent: { chainId: 11155111, registry: REGISTRY, agentId: "1" } }) });
    expect((await refusal(prepare(d, opts))).code).toBe("AGENT_MISMATCH");
  });

  it("reports a payTo conflict and still pays the ENS address", async () => {
    const { d } = deps({ inv: invoice({ payTo: "0x000000000000000000000000000000000BAdBEEF" }) });
    const p = await prepare(d, opts);
    expect(p.approval.recipient).toBe(PAYOUT);
    expect(p.conflicts).toHaveLength(1);
    expect(p.conflicts[0]).toMatchObject({ field: "payTo", using: PAYOUT });
  });

  it("does not flag a payTo that matches ENS", async () => {
    const { d } = deps({ inv: invoice({ payTo: PAYOUT.toLowerCase() }) });
    expect((await prepare(d, opts)).conflicts).toEqual([]);
  });

  it("ignores an invoice-supplied settlement contract", async () => {
    const { d } = deps({ inv: invoice({ settlement: { chainId: 11155111, address: OTHER } }) });
    const p = await prepare(d, opts);
    expect(p.typedData.domain.verifyingContract).toBe(SETTLEMENT);
    expect(p.conflicts[0]).toMatchObject({ field: "settlement", using: SETTLEMENT });
  });

  it("refuses an invoice for another vendor", async () => {
    const { d } = deps({ inv: invoice({ vendor: "someone-else.eth" }) });
    expect((await refusal(prepare(d, opts))).code).toBe("VENDOR_MISMATCH");
  });

  it("refuses an invoice on another chain", async () => {
    const { d } = deps({ inv: invoice({ token: { symbol: "USDC", chainId: 1, address: USDC, decimals: 6 } }) });
    expect((await refusal(prepare(d, opts))).code).toBe("WRONG_CHAIN");
  });

  it("refuses a token the vendor's payment-preference doesn't list", async () => {
    const { d } = deps({ inv: invoice({ token: { symbol: "FAKE", chainId: 11155111, address: OTHER, decimals: 6 } }) });
    const e = await refusal(prepare(d, opts));
    expect(e.code).toBe("TOKEN_NOT_ACCEPTED");
    expect(e.message).toContain("FAKE");
  });

  it("accepts the invoice token when the vendor sets no payment-preference", async () => {
    const { d } = deps({ vendor: { paymentPreference: null } });
    expect((await prepare(d, opts)).approval.token).toBe(USDC);
  });

  it("refuses when the payer can't cover the amount", async () => {
    const { d } = deps({ balanceOf: async () => 2_499_999n });
    const e = await refusal(prepare(d, opts));
    expect(e.code).toBe("INSUFFICIENT_BALANCE");
    expect(e.message).toContain("2.499999 USDC; invoice needs 2.5");
  });

  it("refuses an invoice the payer already settled", async () => {
    const { d } = deps({ isPaid: async (payer: Address) => payer === PAYER });
    expect((await refusal(prepare(d, opts))).code).toBe("ALREADY_PAID");
  });

  describe("paying with another token through Uniswap", () => {
    const WETH = getAddress("0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14");
    const payWith = { token: WETH, symbol: "WETH", decimals: 18 };
    const balances = (weth: bigint, usdc = 0n) => async (token: Address) => (token === WETH ? weth : usdc);

    it("quotes the swap, caps input at quote plus 1% and signs a SwapApproval", async () => {
      const asked: [Address, Address, bigint][] = [];
      const { d } = deps({
        balanceOf: balances(10n ** 18n),
        quoteSwap: async (tokenIn, tokenOut, amountOut) => {
          asked.push([tokenIn, tokenOut, amountOut]);
          return { quotedIn: 53_480_009_327_991n, fee: 500 };
        },
      });
      const p = await prepare(d, { ...opts, payWith });
      expect(asked).toEqual([[WETH, USDC, 2_500_000n]]);
      expect(p.swap).toEqual({ tokenIn: WETH, maxAmountIn: 54_014_809_421_271n, fee: 500, quotedIn: 53_480_009_327_991n });
      expect(p.approval.recipient).toBe(PAYOUT);
      expect(p.approval.token).toBe(USDC);
      expect(p.typedData.primaryType).toBe("SwapApproval");
      expect(p.typedData.message).toMatchObject({ tokenIn: WETH, maxAmountIn: 54_014_809_421_271n, fee: 500 });
    });

    it("doesn't need the invoice token when paying with another one", async () => {
      const { d } = deps({ balanceOf: balances(10n ** 18n, 0n), quoteSwap: async () => ({ quotedIn: 1n, fee: 500 }) });
      expect((await prepare(d, { ...opts, payWith })).swap?.tokenIn).toBe(WETH);
    });

    it("refuses when no pool quotes the pair", async () => {
      const { d } = deps({ balanceOf: balances(10n ** 18n), quoteSwap: async () => null });
      const e = await refusal(prepare(d, { ...opts, payWith }));
      expect(e.code).toBe("SWAP_QUOTE_FAILED");
      expect(e.message).toContain("2.5 USDC for WETH");
    });

    it("refuses when no quoter is configured", async () => {
      const { d } = deps({ balanceOf: balances(10n ** 18n) });
      expect((await refusal(prepare(d, { ...opts, payWith }))).code).toBe("SWAP_QUOTE_FAILED");
    });

    it("refuses when the payer can't cover the capped input", async () => {
      const { d } = deps({ balanceOf: balances(100n), quoteSwap: async () => ({ quotedIn: 100n, fee: 500 }) });
      const e = await refusal(prepare(d, { ...opts, payWith }));
      expect(e.code).toBe("INSUFFICIENT_BALANCE");
      expect(e.message).toContain("swap needs up to");
    });

    it("pays directly when the chosen token is the invoice token", async () => {
      const { d } = deps();
      const p = await prepare(d, { ...opts, payWith: { token: USDC, symbol: "USDC", decimals: 6 } });
      expect(p.swap).toBeNull();
      expect(p.typedData.primaryType).toBe("Approval");
    });
  });
});
