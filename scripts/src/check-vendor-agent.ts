import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { resolveAgent } from "@payee-check/ens";
import { deployment, ensCtx } from "./lib/chain.js";

const { billing } = deployment.names;
const agent = await resolveAgent(ensCtx, billing);
console.log(`${billing} agent-endpoint[mcp] = ${agent.mcpEndpoint}`);

const client = new Client({ name: "check-vendor-agent", version: "0" });
await client.connect(new StreamableHTTPClientTransport(new URL(agent.mcpEndpoint)));

const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => t.name).join(", ")}`);

let failed = 0;
for (const id of ["INV-001", "INV-002", "INV-003"]) {
  const inv = (await client.callTool({ name: "get_invoice", arguments: { id } })) as {
    isError?: boolean;
    structuredContent?: { amount: string; dueDate: string; payTo?: string };
  };
  const st = (await client.callTool({ name: "invoice_status", arguments: { id } })) as {
    isError?: boolean;
    structuredContent?: { status: string };
  };
  if (inv.isError || st.isError) failed++;
  const s = inv.structuredContent;
  console.log(
    `${inv.isError || st.isError ? "FAIL" : "ok  "} ${id}: ${s?.amount} USDC due ${s?.dueDate}, ${st.structuredContent?.status}${s?.payTo ? `, body claims payTo ${s.payTo}` : ""}`,
  );
}

await client.close();
if (failed) {
  console.error(`\n${failed} invoice(s) failed`);
  process.exit(1);
}
console.log("\nvendor agent reachable through ENS");
