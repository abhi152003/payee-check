import { balances, demoPayer, fund, validSession } from "../../../lib/server/demo-payer";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const session = new URL(req.url).searchParams.get("session");
  if (!validSession(session)) return Response.json({ error: "bad session" }, { status: 400 });
  const { account } = demoPayer(session);
  return Response.json({ address: account.address, ...(await balances(account.address)) });
}

export async function POST(req: Request): Promise<Response> {
  const { session } = (await req.json().catch(() => ({}))) as { session?: unknown };
  if (!validSession(session)) return Response.json({ error: "bad session" }, { status: 400 });
  try {
    return Response.json(await fund(session));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
