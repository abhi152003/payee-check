import { isAddressEqual } from "viem";
import { type SwapTerms, approvalTypedData, signApproval, submit, swapApprovalTypedData } from "@payee-check/payer-agent";
import { accountOf, deployment, publicClient, settlement } from "../../../lib/server/chain";
import { demoPayer, ensureFunds, ensureWeth, validSession, wethOf } from "../../../lib/server/demo-payer";
import { type ApprovalJson, type PayResult, type SwapView, fromApprovalJson } from "../../../lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request): Promise<Response> {
  const { session, approval: raw, swap: rawSwap } = (await req.json().catch(() => ({}))) as {
    session?: unknown;
    approval?: ApprovalJson;
    swap?: SwapView | null;
  };
  if (!validSession(session) || !raw) return Response.json({ error: "session and approval are required" }, { status: 400 });

  const { account, wallet } = demoPayer(session);
  const approval = fromApprovalJson(raw);
  if (!isAddressEqual(approval.payer, account.address)) {
    return Response.json({ error: "approval is not for this session's demo payer" }, { status: 400 });
  }

  try {
    const swap: SwapTerms | null = rawSwap
      ? { tokenIn: rawSwap.tokenIn, maxAmountIn: BigInt(rawSwap.maxAmountIn), fee: rawSwap.fee, quotedIn: BigInt(rawSwap.quotedIn) }
      : null;
    const funding = swap ? await ensureWeth(session, swap.maxAmountIn) : await ensureFunds(session, approval.amount);
    const before = swap ? await wethOf(account.address) : 0n;
    const approver = accountOf("APPROVER_PRIVATE_KEY");
    const typedData = swap
      ? swapApprovalTypedData(approval, swap, deployment.chainId, settlement)
      : approvalTypedData(approval, deployment.chainId, settlement);
    const signed = await signApproval({ typedData } as never, {
      address: approver.address,
      signTypedData: (td) => approver.signTypedData(td as never),
    });
    const r = await submit({ approval, settlement, swap }, signed, { client: publicClient as never, payer: wallet as never });
    const steps = [...funding, ...r.steps];
    const spent = swap && r.ok ? (before - (await wethOf(account.address))).toString() : undefined;
    const res: PayResult = r.ok ? { ...r, steps, ...(spent ? { spent } : {}) } : { ...r, steps, args: r.args.map(String) };
    return Response.json(res);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
