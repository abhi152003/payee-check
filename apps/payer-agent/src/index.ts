import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { type Hex, createWalletClient, formatUnits, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { loadConfig, required, rpcUrlFor } from "@payee-check/config";
import { billingAgentClaim, ensContextFromConfig } from "@payee-check/ens";
import { type Prepared, chainDeps, prepare } from "./prepare.js";
import { PayerRefusal } from "./refusal.js";
import { signApproval, submit } from "./submit.js";

const envFile = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const usage =
  "usage: pay <billing name> <invoice id> [--yes] [--dry-run] [--expiry-minutes N] [--pay-with weth] [--slippage-bps N]";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    yes: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "expiry-minutes": { type: "string", default: "60" },
    "pay-with": { type: "string" },
    "slippage-bps": { type: "string", default: "100" },
  },
});
const [command, billingName, invoiceId] = positionals;
if (command !== "pay" || !billingName || !invoiceId) {
  console.error(usage);
  process.exit(2);
}

const { env, deployment } = loadConfig();
const explorer = "https://sepolia.etherscan.io";
const payerAccount = privateKeyToAccount(required(env.PAYER_PRIVATE_KEY, "PAYER_PRIVATE_KEY") as Hex);
const approverAccount = privateKeyToAccount(required(env.APPROVER_PRIVATE_KEY, "APPROVER_PRIVATE_KEY") as Hex);
const settlement = required(deployment.contracts.settlement, "contracts.settlement");
const ctx = ensContextFromConfig(env, deployment);
const claim = billingAgentClaim(deployment);
const payWithName = values["pay-with"]?.toLowerCase();
if (payWithName !== undefined && payWithName !== "weth") {
  console.error(`--pay-with supports weth only; got ${values["pay-with"]}`);
  process.exit(2);
}
const payWith = payWithName
  ? {
      token: required(deployment.tokens.weth, "tokens.weth"),
      symbol: "WETH",
      decimals: 18,
      slippageBps: Number(values["slippage-bps"]),
    }
  : undefined;
if (!claim) {
  console.error("deployments file has no erc8004 registry and agentId for the billing agent");
  process.exit(2);
}

function show(p: Prepared) {
  const a = p.approval;
  const human = `${formatUnits(a.amount, p.invoice.token.decimals)} ${p.invoice.token.symbol}`;
  const rows: [string, string][] = [
    ["billing agent", `${p.billingName} (ERC-8004 #${p.verification.claim.agentId}, ENSIP-25 verified)`],
    ["agent endpoint", p.agent.mcpEndpoint],
    ["invoice", `${p.invoice.id} from ${p.invoice.issuer}, due ${p.invoice.dueDate}`],
    ["vendor", p.vendorName],
    ["recipient", `${a.recipient} (from ENS addr of ${p.vendorName})`],
    ["amount", `${human} (${a.amount} base units)`],
    ["token", a.token],
    ...(p.swap && p.payWith
      ? ([
          ["pay with", `${p.payWith.symbol} ${p.swap.tokenIn}, Uniswap v3 exact output, ${p.swap.fee / 10_000}% pool`],
          ["quoted in", `${formatUnits(p.swap.quotedIn, p.payWith.decimals)} ${p.payWith.symbol}`],
          ["max in", `${formatUnits(p.swap.maxAmountIn, p.payWith.decimals)} ${p.payWith.symbol} (unused input is refunded)`],
        ] as [string, string][])
      : []),
    ["invoiceId", a.invoiceId],
    ["vendorName", a.vendorName],
    ["expiry", `${a.expiry} (${new Date(Number(a.expiry) * 1000).toISOString()})`],
    ["payer", a.payer],
    ["approver", approverAccount.address],
    ["settlement", `${p.settlement} on chain ${p.chainId}`],
  ];
  for (const item of p.invoice.lineItems) rows.push(["line item", `${item.quantity} x ${item.unitPrice} ${item.description}`]);
  if (p.invoice.notes) rows.push(["invoice note", p.invoice.notes]);
  const w = Math.max(...rows.map(([k]) => k.length));
  console.log("\nApproval to sign");
  for (const [k, v] of rows) console.log(`  ${k.padEnd(w)}  ${v}`);
  for (const c of p.conflicts) {
    console.log(`\nConflict: invoice ${c.field} is ${c.invoiceSays}`);
    console.log(`  using ${c.using}; ${c.note}`);
  }
}

async function confirm(): Promise<boolean> {
  if (values.yes) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("\nSign and settle? [y/N] ");
  rl.close();
  return answer.trim().toLowerCase() === "y";
}

try {
  const prepared = await prepare(chainDeps(ctx, settlement, deployment.uniswap.quoterV2), {
    billingName,
    invoiceId,
    claim,
    payer: payerAccount.address,
    settlement,
    chainId: deployment.chainId,
    expirySeconds: Number(values["expiry-minutes"]) * 60,
    payWith,
  });
  show(prepared);

  if (values["dry-run"]) {
    console.log("\nDry run: nothing signed or sent.");
    process.exit(0);
  }
  if (!(await confirm())) {
    console.log("Not approved. Nothing signed or sent.");
    process.exit(1);
  }

  const signed = await signApproval(prepared, {
    address: approverAccount.address,
    signTypedData: (td) => approverAccount.signTypedData(td as never),
  });
  const result = await submit(prepared, signed, {
    client: ctx.client as never,
    payer: createWalletClient({ account: payerAccount, chain: sepolia, transport: http(rpcUrlFor(env)) }),
  });
  for (const s of result.steps) console.log(`${s.label}: ${explorer}/tx/${s.txHash}`);
  if (result.ok) {
    console.log(`\nSettled ${prepared.invoice.id}: ${explorer}/tx/${result.txHash}`);
  } else {
    const args = result.args.map(String).join(", ");
    console.error(`\nSettlement refused on chain: ${result.error}(${args})`);
    process.exit(1);
  }
} catch (e) {
  if (e instanceof PayerRefusal) {
    console.error(`\nRefused [${e.code}]: ${e.message}`);
    process.exit(1);
  }
  throw e;
}
