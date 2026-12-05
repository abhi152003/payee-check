import { type Address, erc20Abi, formatUnits, isAddress, isAddressEqual, keccak256, toHex } from "viem";
import { normalize } from "viem/ens";
import {
  type Agent,
  type AgentClaim,
  type AgentVerification,
  type EnsContext,
  EnsError,
  type Vendor,
  dnsEncode,
  parentName,
  pickPayment,
  resolveAgent,
  resolveVendor,
  verifyAgent,
} from "@payee-check/ens";
import { type Invoice, type InvoiceFetcher, fetchInvoiceOverMcp } from "./invoice.js";
import { PayerRefusal } from "./refusal.js";
import {
  type Approval,
  type SwapTerms,
  approvalTypedData,
  settlementAbi,
  swapApprovalTypedData,
} from "./settlement.js";
import { type SwapQuoter, uniswapQuoter, withSlippage } from "./swap.js";

export type PayWith = { token: Address; symbol: string; decimals: number; slippageBps?: number };

export type Conflict = { field: string; invoiceSays: string; using: string; note: string };

export type Prepared = {
  billingName: string;
  vendorName: string;
  agent: Agent;
  verification: AgentVerification & { ok: true };
  invoice: Invoice;
  vendor: Vendor;
  conflicts: Conflict[];
  approval: Approval;
  swap: SwapTerms | null;
  payWith: PayWith | null;
  typedData: ReturnType<typeof approvalTypedData> | ReturnType<typeof swapApprovalTypedData>;
  settlement: Address;
  chainId: number;
};

export type PrepareDeps = {
  resolveAgent: (name: string) => Promise<Agent>;
  verifyAgent: (name: string, claim: AgentClaim) => Promise<AgentVerification>;
  resolveVendor: (name: string) => Promise<Vendor>;
  fetchInvoice: InvoiceFetcher;
  balanceOf: (token: Address, owner: Address) => Promise<bigint>;
  isPaid: (payer: Address, invoiceId: `0x${string}`) => Promise<boolean>;
  quoteSwap?: SwapQuoter;
  now: () => number;
};

export function chainDeps(ctx: EnsContext, settlement: Address, quoter?: Address | null): PrepareDeps {
  return {
    ...(quoter ? { quoteSwap: uniswapQuoter(ctx.client as never, quoter) } : {}),
    resolveAgent: (n) => resolveAgent(ctx, n),
    verifyAgent: (n, c) => verifyAgent(ctx, n, c),
    resolveVendor: (n) => resolveVendor(ctx, n),
    fetchInvoice: fetchInvoiceOverMcp,
    balanceOf: (token, owner) =>
      ctx.client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
    isPaid: (payer, id) =>
      ctx.client.readContract({ address: settlement, abi: settlementAbi, functionName: "s_paid", args: [payer, id] }),
    now: () => Math.floor(Date.now() / 1000),
  };
}

async function ens<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof EnsError) throw new PayerRefusal("ENS_RECORD", e.message);
    throw e;
  }
}

export async function prepare(
  deps: PrepareDeps,
  opts: {
    billingName: string;
    invoiceId: string;
    claim: AgentClaim;
    payer: Address;
    settlement: Address;
    chainId: number;
    expirySeconds?: number;
    payWith?: PayWith;
  },
): Promise<Prepared> {
  const billingName = normalize(opts.billingName);
  if (billingName.split(".").length < 3) {
    throw new PayerRefusal(
      "NOT_A_BILLING_NAME",
      `${billingName} is not a billing agent name; expected a subname such as billing.<vendor>.eth`,
    );
  }
  const vendorName = parentName(billingName);

  const agent = await ens(deps.resolveAgent(billingName));
  const verification = await ens(deps.verifyAgent(billingName, opts.claim));
  if (!verification.ok) {
    throw new PayerRefusal(
      "AGENT_UNVERIFIED",
      `${billingName} failed the ENSIP-25 check, so no invoice was fetched: ${verification.reason}`,
    );
  }

  const invoice = await deps.fetchInvoice(agent.mcpEndpoint, opts.invoiceId);
  const said = invoice.agent;
  if (
    said.chainId !== opts.claim.chainId ||
    !isAddressEqual(said.registry, opts.claim.registry) ||
    BigInt(said.agentId) !== opts.claim.agentId
  ) {
    throw new PayerRefusal(
      "AGENT_MISMATCH",
      `invoice names agent #${said.agentId} on ${said.registry}, but ${billingName} was verified as #${opts.claim.agentId}`,
    );
  }

  if (normalize(invoice.vendor) !== vendorName) {
    throw new PayerRefusal(
      "VENDOR_MISMATCH",
      `invoice is for ${invoice.vendor}, but ${billingName} belongs to ${vendorName}`,
    );
  }
  if (invoice.token.chainId !== opts.chainId) {
    throw new PayerRefusal("WRONG_CHAIN", `invoice asks for chain ${invoice.token.chainId}; this payer is on ${opts.chainId}`);
  }

  const vendor = await ens(deps.resolveVendor(vendorName));
  const recipient = vendor.payout;
  const conflicts: Conflict[] = [];
  if (invoice.payTo !== undefined && !(isAddress(invoice.payTo) && isAddressEqual(invoice.payTo, recipient))) {
    conflicts.push({
      field: "payTo",
      invoiceSays: invoice.payTo,
      using: recipient,
      note: `ignored; paying the address ${vendorName} resolves to on ENS`,
    });
  }
  if (invoice.settlement && !isAddressEqual(invoice.settlement.address, opts.settlement)) {
    conflicts.push({
      field: "settlement",
      invoiceSays: invoice.settlement.address,
      using: opts.settlement,
      note: "ignored; using the payer's configured settlement contract",
    });
  }

  const amount = BigInt(invoice.amountBaseUnits);
  const token = invoice.token.address;
  if (vendor.paymentPreference !== null) {
    const accepted = vendor.paymentPreference.some(
      (p) => p.chainId === opts.chainId && p.token !== null && isAddressEqual(p.token, token),
    );
    if (!accepted) {
      throw new PayerRefusal(
        "TOKEN_NOT_ACCEPTED",
        `${vendorName}'s payment-preference doesn't list ${invoice.token.symbol} (${token}) on chain ${opts.chainId}`,
      );
    }
  }
  const payWith = opts.payWith ?? null;
  let swap: SwapTerms | null = null;
  if (payWith && !isAddressEqual(payWith.token, token)) {
    if (!deps.quoteSwap) throw new PayerRefusal("SWAP_QUOTE_FAILED", "no Uniswap quoter is configured for this chain");
    const quote = await deps.quoteSwap(payWith.token, token, amount);
    if (!quote) {
      throw new PayerRefusal(
        "SWAP_QUOTE_FAILED",
        `no Uniswap v3 pool quoted ${formatUnits(amount, invoice.token.decimals)} ${invoice.token.symbol} for ${payWith.symbol}`,
      );
    }
    const maxAmountIn = withSlippage(quote.quotedIn, payWith.slippageBps ?? 100);
    const held = await deps.balanceOf(payWith.token, opts.payer);
    if (held < maxAmountIn) {
      throw new PayerRefusal(
        "INSUFFICIENT_BALANCE",
        `payer holds ${formatUnits(held, payWith.decimals)} ${payWith.symbol}; the swap needs up to ${formatUnits(maxAmountIn, payWith.decimals)}`,
      );
    }
    swap = { tokenIn: payWith.token, maxAmountIn, fee: quote.fee, quotedIn: quote.quotedIn };
  } else {
    const balance = await deps.balanceOf(token, opts.payer);
    const pick = pickPayment(
      vendor.paymentPreference ?? [{ chainId: opts.chainId, token }],
      [{ chainId: opts.chainId, token, balance }],
      () => amount,
    );
    if (!pick) {
      throw new PayerRefusal(
        "INSUFFICIENT_BALANCE",
        `payer holds ${formatUnits(balance, invoice.token.decimals)} ${invoice.token.symbol}; invoice needs ${formatUnits(amount, invoice.token.decimals)}`,
      );
    }
  }

  const invoiceKey = keccak256(toHex(invoice.id));
  if (await deps.isPaid(opts.payer, invoiceKey)) {
    throw new PayerRefusal("ALREADY_PAID", `${invoice.id} is already settled by ${opts.payer}`);
  }

  const approval: Approval = {
    invoiceId: invoiceKey,
    vendorName: dnsEncode(vendorName),
    recipient,
    token,
    amount,
    expiry: BigInt(deps.now() + (opts.expirySeconds ?? 3600)),
    payer: opts.payer,
  };

  return {
    billingName,
    vendorName,
    agent,
    verification: verification as AgentVerification & { ok: true },
    invoice,
    vendor,
    conflicts,
    approval,
    swap,
    payWith: swap ? payWith : null,
    typedData: swap
      ? swapApprovalTypedData(approval, swap, opts.chainId, opts.settlement)
      : approvalTypedData(approval, opts.chainId, opts.settlement),
    settlement: opts.settlement,
    chainId: opts.chainId,
  };
}
