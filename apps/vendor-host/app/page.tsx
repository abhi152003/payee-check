import { deps } from "../lib/agent";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main>
      <h1>{deps.billingName}</h1>
      <p>
        MCP server for this billing agent. POST JSON-RPC to <code>/mcp</code>. Tools: <code>get_invoice</code>,{" "}
        <code>invoice_status</code>.
      </p>
      <p>Invoices: {deps.book.ids().join(", ")}</p>
    </main>
  );
}
