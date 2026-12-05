import { isAddressEqual } from "viem";
import { approvalTypedData, signApproval, submit } from "@payee-check/payer-agent";
import { accountOf, deployment, publicClient, settlement } from "../../../lib/server/chain";
import { demoPayer, validSession } from "../../../lib/server/demo-payer";
import { type ApprovalJson, type PayResult, fromApprovalJson } from "../../../lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const { session, approval: raw } = (await req.json().catch(() => ({}))) as { session?: unknown; approval?: ApprovalJson };
  if (!validSession(session) || !raw) return Response.json({ error: "session and approval are required" }, { status: 400 });

  const { account, wallet } = demoPayer(session);
  const approval = fromApprovalJson(raw);
  if (!isAddressEqual(approval.payer, account.address)) {
    return Response.json({ error: "approval is not for this session's demo payer" }, { status: 400 });
  }

  try {
    const approver = accountOf("APPROVER_PRIVATE_KEY");
    const typedData = approvalTypedData(approval, deployment.chainId, settlement);
    const signed = await signApproval({ typedData } as never, {
      address: approver.address,
      signTypedData: (td) => approver.signTypedData(td),
    });
    const r = await submit({ approval, settlement }, signed, { client: publicClient as never, payer: wallet as never });
    const res: PayResult = r.ok ? r : { ...r, args: r.args.map(String) };
    return Response.json(res);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
