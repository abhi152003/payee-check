import { isAddress, isAddressEqual } from "viem";
import { PayerRefusal, chainDeps, prepare } from "@payee-check/payer-agent";
import { claim, deployment, ensCtx, publicClient, quoterV2, settlement, weth } from "../../../lib/server/chain";
import { ETH_TOP_UP, demoPayer, treasurerUsdc, validSession } from "../../../lib/server/demo-payer";
import { type PrepareResponse, toApprovalJson } from "../../../lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as {
    billingName?: string;
    invoiceId?: string;
    payer?: string;
    session?: string;
    payWith?: string;
  };
  const { billingName, invoiceId } = body;
  const demo = validSession(body.session);
  const payer = demo ? demoPayer(body.session as string).account.address : body.payer;
  if (!billingName || !invoiceId || !payer || !isAddress(payer)) {
    return Response.json({ ok: false, code: "BAD_REQUEST", message: "billingName, invoiceId and payer are required" }, { status: 400 });
  }
  try {
    const swap = demo && body.payWith === "weth";
    const deps = chainDeps(ensCtx, settlement, quoterV2);
    if (demo) {
      const own = deps.balanceOf;
      deps.balanceOf = async (token, owner) =>
        (await own(token, owner)) +
        (isAddressEqual(token, weth) ? await publicClient.getBalance({ address: owner }) + ETH_TOP_UP : await treasurerUsdc());
    }
    const p = await prepare(deps, {
      billingName,
      invoiceId: invoiceId.trim(),
      claim,
      payer,
      settlement,
      chainId: deployment.chainId,
      expirySeconds: 1800,
      ...(swap ? { payWith: { token: weth, symbol: "WETH", decimals: 18, slippageBps: 100 } } : {}),
    });
    const res: PrepareResponse = {
      ok: true,
      prepared: {
        billingName: p.billingName,
        vendorName: p.vendorName,
        agent: {
          mcpEndpoint: p.agent.mcpEndpoint,
          context: p.agent.context,
          agentId: p.verification.claim.agentId.toString(),
          registry: p.verification.claim.registry,
          owner: p.verification.owner,
        },
        invoice: {
          id: p.invoice.id,
          vendor: p.invoice.vendor,
          issuer: p.invoice.issuer,
          dueDate: p.invoice.dueDate,
          amount: p.invoice.amount,
          token: { symbol: p.invoice.token.symbol, address: p.invoice.token.address, decimals: p.invoice.token.decimals },
          lineItems: p.invoice.lineItems,
          notes: p.invoice.notes,
          payTo: p.invoice.payTo,
        },
        payout: p.vendor.payout,
        paymentPreference: p.vendor.paymentPreference,
        conflicts: p.conflicts,
        approval: toApprovalJson(p.approval),
        settlement: p.settlement,
        chainId: p.chainId,
        swap: p.swap
          ? {
              tokenIn: p.swap.tokenIn,
              symbol: "WETH",
              decimals: 18,
              quotedIn: p.swap.quotedIn.toString(),
              maxAmountIn: p.swap.maxAmountIn.toString(),
              fee: p.swap.fee,
            }
          : null,
      },
    };
    return Response.json(res);
  } catch (e) {
    if (e instanceof PayerRefusal) {
      return Response.json({ ok: false, code: e.code, message: e.message } satisfies PrepareResponse);
    }
    return Response.json({ ok: false, code: "ERROR", message: (e as Error).message } satisfies PrepareResponse, { status: 500 });
  }
}
