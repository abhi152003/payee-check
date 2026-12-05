import { deps } from "../../lib/agent";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ ok: true, agent: deps.billingName, invoices: deps.book.ids() });
}
