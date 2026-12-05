import { balances, demoPayer, validSession } from "../../../lib/server/demo-payer";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const session = new URL(req.url).searchParams.get("session");
  if (!validSession(session)) return Response.json({ error: "bad session" }, { status: 400 });
  const { account } = demoPayer(session);
  return Response.json({ address: account.address, ...(await balances(account.address)) });
}
