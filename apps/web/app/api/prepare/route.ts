import { isAddress } from "viem";
import { PayerRefusal, chainDeps, prepare } from "@payee-check/payer-agent";
import { claim, deployment, ensCtx, settlement } from "../../../lib/server/chain";
import { type PrepareResponse, toApprovalJson } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { billingName?: string; invoiceId?: string; payer?: string };
  const { billingName, invoiceId, payer } = body;
  if (!billingName || !invoiceId || !payer || !isAddress(payer)) {
    return Response.json({ ok: false, code: "BAD_REQUEST", message: "billingName, invoiceId and payer are required" }, { status: 400 });
  }
  try {
    const p = await prepare(chainDeps(ensCtx, settlement), {
      billingName,
      invoiceId: invoiceId.trim(),
      claim,
      payer,
      settlement,
      chainId: deployment.chainId,
      expirySeconds: 1800,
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
