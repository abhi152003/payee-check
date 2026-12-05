import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type Address,
  type Hex,
  concat,
  createWalletClient,
  erc20Abi,
  formatUnits,
  getAddress,
  http,
  isAddressEqual,
  keccak256,
  parseEther,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { normalize } from "viem/ens";
import { sepolia } from "viem/chains";
import { required, requireEnv } from "@payee-check/config";
import { agentRegistrationKey, billingAgentClaim, movedEndpoint, resolveAgent } from "@payee-check/ens";
import {
  type Prepared,
  PayerRefusal,
  chainDeps,
  fetchInvoiceOverMcp,
  prepare,
  settlementAbi,
  signApproval,
  submit,
} from "@payee-check/payer-agent";
import { deployment, ensCtx, env, explorerTx, publicClient, rpcUrl, walletFor } from "./lib/chain.js";
import { setAddrCall, setTextCall } from "@payee-check/ens";
import { revertReason } from "@payee-check/ens";

const save = process.argv.includes("--save");
const runId = Date.now().toString();
const lines: string[] = [];
const out = (s = "") => {
  lines.push(s);
  console.log(s);
};

const ur = deployment.ens.universalResolver;
const { vendor, billing } = deployment.names;
const vendorResolver = required(deployment.resolvers.vendor, "resolvers.vendor") as Address;
const billingResolver = required(deployment.resolvers.billing, "resolvers.billing") as Address;
const settlement = required(deployment.contracts.settlement, "contracts.settlement") as Address;
const usdc = required(deployment.tokens.usdc, "tokens.usdc") as Address;
const claim = billingAgentClaim(deployment);
if (!claim) throw new Error("deployments file has no erc8004 registry and agentId");
const registrationKey = agentRegistrationKey(claim.chainId, claim.registry, claim.agentId);

const treasurer = walletFor("TREASURER_PRIVATE_KEY");
const agent = walletFor("BILLING_AGENT_PRIVATE_KEY");
const approver = privateKeyToAccount(requireEnv(env, "APPROVER_PRIVATE_KEY") as Hex);
const runPayer = privateKeyToAccount(keccak256(concat([requireEnv(env, "PAYER_PRIVATE_KEY") as Hex, toHex(runId)])));
const payerWallet = createWalletClient({ account: runPayer, chain: sepolia, transport: http(rpcUrl) });
const payerKey = walletFor("PAYER_PRIVATE_KEY");
const FUND = 14_875_000n;
let funder: { wallet: typeof treasurer; label: string } = { wallet: treasurer, label: "treasurer" };
const expectedPayout = treasurer.account.address;
const signer = { address: approver.address, signTypedData: (td: Prepared["typedData"]) => approver.signTypedData(td as never) };
const deps = chainDeps(ensCtx, settlement);

const usdcOf = (a: Address) =>
  publicClient.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [a] });
const fmt = (v: bigint) => `${formatUnits(v, 6)} USDC`;
const vendorAddr = async () =>
  (await publicClient.getEnsAddress({ name: normalize(vendor), universalResolverAddress: ur })) as Address;
const text = (name: string, key: string) =>
  publicClient.getEnsText({ name: normalize(name), key, universalResolverAddress: ur });

async function send(wallet: typeof treasurer, to: Address, data: Hex): Promise<Hex> {
  const hash = await wallet.sendTransaction({ to, data } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`reverted: ${explorerTx(hash)}`);
  return hash;
}

const prepOpts = (invoiceId: string) => ({
  billingName: billing,
  invoiceId,
  claim,
  payer: runPayer.address,
  settlement,
  chainId: deployment.chainId,
  expirySeconds: 1800,
});

class CaseFailure extends Error {}
const expect = (ok: boolean, msg: string) => {
  if (!ok) throw new CaseFailure(msg);
};

async function payAndCheck(invoiceId: string) {
  const p = await prepare(deps, prepOpts(invoiceId));
  const signed = await signApproval(p, signer);
  const before = await usdcOf(p.approval.recipient);
  const r = await submit(p, signed, { client: publicClient as never, payer: payerWallet as never });
  for (const s of r.steps) out(`  ${s.label}: ${explorerTx(s.txHash)}`);
  if (!r.ok) throw new CaseFailure(`settle refused: ${r.error}(${r.args.map(String).join(", ")})`);
  const gained = (await usdcOf(p.approval.recipient)) - before;
  expect(gained === p.approval.amount, `recipient gained ${fmt(gained)}, expected ${fmt(p.approval.amount)}`);
  return { p, tx: r.txHash, gained };
}

const results: { n: number; title: string; ok: boolean; detail: string }[] = [];

async function runCase(n: number, title: string, body: () => Promise<string>, restore?: () => Promise<void>) {
  out(`\n[${n}] ${title}`);
  let ok = false;
  let detail: string;
  try {
    detail = await body();
    ok = true;
  } catch (e) {
    detail = e instanceof CaseFailure || e instanceof PayerRefusal ? e.message : (e as Error).stack ?? String(e);
  } finally {
    if (restore) await restore();
  }
  out(`${ok ? "PASS" : "FAIL"} [${n}] ${detail}`);
  results.push({ n, title, ok, detail });
}

async function restoreVendorAddr() {
  if (!isAddressEqual(await vendorAddr(), expectedPayout)) {
    const h = await send(treasurer, vendorResolver, setAddrCall(vendor, expectedPayout));
    out(`  restored ${vendor} addr to ${expectedPayout}: ${explorerTx(h)}`);
  }
}

async function restoreRegistration() {
  if ((await text(billing, registrationKey)) !== "1") {
    const h = await send(treasurer, billingResolver, setTextCall(billing, registrationKey, "1"));
    out(`  restored ${registrationKey}: ${explorerTx(h)}`);
  }
}

async function preflight() {
  out(`Payee Check demo, run ${runId}, chain ${deployment.chainId}`);
  out(`vendor ${vendor}, billing agent ${billing} (ERC-8004 #${claim!.agentId})`);
  out(`payer for this run ${runPayer.address}, approver ${approver.address}`);
  await restoreVendorAddr();
  await restoreRegistration();
  const a = await resolveAgent(ensCtx, billing);
  try {
    await fetchInvoiceOverMcp(a.mcpEndpoint, "INV-001");
  } catch (e) {
    throw new Error(`vendor agent at ${a.mcpEndpoint} is not answering; start it first (${(e as Error).message})`);
  }
  const fund = FUND;
  if ((await usdcOf(treasurer.account.address)) < fund) {
    if ((await usdcOf(payerKey.account.address)) < fund)
      throw new Error(`neither the treasurer nor the payer key holds ${fmt(fund)} for this run`);
    funder = { wallet: payerKey, label: "payer key" };
  }
  const t = await funder.wallet.writeContract({
    address: usdc,
    abi: erc20Abi,
    functionName: "transfer",
    args: [runPayer.address, fund],
  });
  await publicClient.waitForTransactionReceipt({ hash: t });
  const e = await treasurer.sendTransaction({ to: runPayer.address, value: parseEther("0.006") });
  await publicClient.waitForTransactionReceipt({ hash: e });
  out(`${funder.label} funded run payer with ${fmt(fund)} for INV-001 to INV-003, treasurer sent 0.006 ETH: ${explorerTx(t)}`);
}

async function sweep() {
  const left = await usdcOf(runPayer.address);
  if (left > 0n) {
    const h = await payerWallet.writeContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "transfer",
      args: [funder.wallet.account.address, left],
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
  const bal = await publicClient.getBalance({ address: runPayer.address });
  const fees = await publicClient.estimateFeesPerGas();
  const cost = 21_000n * (fees.maxFeePerGas ?? 0n) * 2n;
  if (bal > cost) {
    const h = await payerWallet.sendTransaction({
      to: expectedPayout,
      value: bal - cost,
      gas: 21_000n,
      maxFeePerGas: fees.maxFeePerGas! * 2n,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
  out(`\nswept ${fmt(left)} back to the ${funder.label} and leftover ETH back to the treasurer`);
}

await preflight();

await runCase(1, "Allowed: verified agent, invoice paid to the vendor's ENS address", async () => {
  const { p, tx } = await payAndCheck("INV-001");
  expect(p.conflicts.length === 0, "unexpected conflicts");
  return `INV-001 paid ${fmt(p.approval.amount)} to ${p.approval.recipient} (${vendor}): ${explorerTx(tx)}`;
});

await runCase(2, "Agent can move its endpoint but cannot redirect payments", async () => {
  const current = required(await text(billing, "agent-endpoint[mcp]"), "agent-endpoint[mcp]");
  const moved = movedEndpoint(current);
  const rotate = await send(agent, billingResolver, setTextCall(billing, "agent-endpoint[mcp]", moved));
  out(`  agent key set agent-endpoint[mcp] = ${moved}: ${explorerTx(rotate)}`);
  const seen = await resolveAgent(ensCtx, billing);
  expect(seen.mcpEndpoint === moved, `payer resolved ${seen.mcpEndpoint}, expected ${moved}`);
  const inv = await fetchInvoiceOverMcp(seen.mcpEndpoint, "INV-002");
  out(`  payer followed ENS to the new endpoint and fetched ${inv.id}`);
  const back = await send(agent, billingResolver, setTextCall(billing, "agent-endpoint[mcp]", current));
  out(`  agent key moved it back to ${current}: ${explorerTx(back)}`);

  const before = await vendorAddr();
  const data = setAddrCall(vendor, agent.account.address);
  const reason = await revertReason(publicClient as never, agent.account.address, vendorResolver, data);
  expect(reason === "EACUnauthorizedAccountRoles", `eth_call gave ${reason ?? "success"}`);
  const hash = await agent.sendTransaction({ to: vendorResolver, data, gas: 150_000n } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const after = await vendorAddr();
  expect(receipt.status === "reverted", `setAddress was ${receipt.status}`);
  expect(isAddressEqual(after, before), `vendor addr changed to ${after}`);
  return `agent setAddress on ${vendor} reverted with ${reason}, addr unchanged: ${explorerTx(hash)}`;
});

await runCase(
  3,
  "Stale approval: vendor address changes after signing, settle reverts",
  async () => {
    const p = await prepare(deps, prepOpts("INV-002"));
    const signed = await signApproval(p, signer);
    out(`  approver signed INV-002 for ${fmt(p.approval.amount)} to ${p.approval.recipient}`);
    const changeTo = getAddress(approver.address);
    const change = await send(treasurer, vendorResolver, setAddrCall(vendor, changeTo));
    out(`  treasurer changed ${vendor} addr to ${changeTo}: ${explorerTx(change)}`);

    const watched = [runPayer.address, p.approval.recipient, changeTo];
    const before = await Promise.all(watched.map(usdcOf));
    const r = await submit(p, signed, { client: publicClient as never, payer: payerWallet as never });
    for (const s of r.steps) out(`  ${s.label}: ${explorerTx(s.txHash)}`);
    expect(!r.ok && r.error === "PayeeSettlement__AddressChanged", `expected AddressChanged, got ${r.ok ? "a settlement" : r.error}`);
    out(`  simulation refused: ${r.ok ? "" : `${r.error}(${r.args.map(String).join(", ")})`}`);

    const hash = await payerWallet.writeContract({
      address: settlement,
      abi: settlementAbi,
      functionName: "settle",
      args: [p.approval, signed.signature],
      gas: 300_000n,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    expect(receipt.status === "reverted", `on-chain settle was ${receipt.status}`);
    const after = await Promise.all(watched.map(usdcOf));
    expect(after.every((v, i) => v === before[i]), "a USDC balance moved");
    return `settle reverted on chain with PayeeSettlement__AddressChanged, no USDC moved: ${explorerTx(hash)}`;
  },
  restoreVendorAddr,
);

await runCase(4, "Invoice address ignored: payTo in the body is reported and not paid", async () => {
  const bad = getAddress("0x000000000000000000000000000000000BAdBEEF");
  const badBefore = await usdcOf(bad);
  const { p, tx } = await payAndCheck("INV-003");
  const c = p.conflicts.find((x) => x.field === "payTo");
  expect(!!c, "no payTo conflict reported");
  out(`  conflict: invoice payTo ${c!.invoiceSays}, ${c!.note}`);
  expect((await usdcOf(bad)) === badBefore, `${bad} received USDC`);
  return `INV-003 paid ${fmt(p.approval.amount)} to ${p.approval.recipient}, ${bad} got nothing: ${explorerTx(tx)}`;
});

await runCase(
  5,
  "Unverified agent: payer refuses before fetching any invoice",
  async () => {
    const h = await send(treasurer, billingResolver, setTextCall(billing, registrationKey, ""));
    out(`  treasurer cleared ${registrationKey}: ${explorerTx(h)}`);
    let fetched = false;
    const spy = { ...deps, fetchInvoice: async (...a: Parameters<typeof deps.fetchInvoice>) => ((fetched = true), deps.fetchInvoice(...a)) };
    try {
      await prepare(spy, prepOpts("INV-002"));
    } catch (e) {
      if (!(e instanceof PayerRefusal)) throw e;
      expect(e.code === "AGENT_UNVERIFIED", `refused with ${e.code}, expected AGENT_UNVERIFIED`);
      expect(!fetched, "invoice was fetched before the refusal");
      return `refused [${e.code}]: ${e.message}`;
    }
    throw new CaseFailure("payer accepted an unverified agent");
  },
  restoreRegistration,
);

await sweep();

const passed = results.filter((r) => r.ok).length;
out(`\n${passed}/${results.length} cases passed`);

if (save) {
  const md = [
    "# Demo run",
    "",
    `Output of \`pnpm demo --save\` on Sepolia, run ${runId} (${new Date(Number(runId)).toISOString()}).`,
    "",
    "| Case | Result |",
    "| --- | --- |",
    ...results.map((r) => `| ${r.n}. ${r.title} | ${r.ok ? "PASS" : "FAIL"} |`),
    "",
    "```",
    ...lines,
    "```",
    "",
  ].join("\n");
  writeFileSync(resolve(import.meta.dirname, "../../docs/demo-run.md"), md);
}

process.exit(passed === results.length ? 0 : 1);
