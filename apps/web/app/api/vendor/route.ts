import { type Address, type Hex, isAddressEqual } from "viem";
import { normalize } from "viem/ens";
import {
  agentRegistrationKey,
  getEnsData,
  decodePaymentPreference,
  revertReason,
  setAddrCall,
  setTextCall,
  verifyAgent,
} from "@payee-check/ens";
import {
  accountOf,
  billingResolver,
  claim,
  deployment,
  ensCtx,
  publicClient,
  usdc,
  vendorResolver,
  walletOf,
} from "../../../lib/server/chain";

export const dynamic = "force-dynamic";

const { vendor, billing } = deployment.names;
const ur = deployment.ens.universalResolver;
const ENDPOINT = "agent-endpoint[mcp]";
const REG = agentRegistrationKey(claim.chainId, claim.registry, claim.agentId);

const text = (name: string, key: string) =>
  publicClient.getEnsText({ name: normalize(name), key, universalResolverAddress: ur });
const vendorAddr = async () =>
  (await publicClient.getEnsAddress({ name: normalize(vendor), universalResolverAddress: ur })) as Address;

async function state() {
  const treasurer = accountOf("TREASURER_PRIVATE_KEY").address;
  const agent = accountOf("BILLING_AGENT_PRIVATE_KEY").address;
  const [addr, rawPref, context, endpoint, registration, verification] = await Promise.all([
    vendorAddr(),
    getEnsData(ensCtx, vendor, "payment-preference"),
    text(billing, "agent-context"),
    text(billing, ENDPOINT),
    text(billing, REG),
    verifyAgent(ensCtx, billing, claim),
  ]);
  let paymentPreference: { chainId: number; token: Address | null; label: string }[] | string | null = null;
  if (rawPref) {
    try {
      paymentPreference = decodePaymentPreference(rawPref).map((p) => ({
        ...p,
        label: p.token && isAddressEqual(p.token, usdc) ? "USDC" : p.token ? "token" : "native",
      }));
    } catch (e) {
      paymentPreference = `malformed: ${(e as Error).message}`;
    }
  }

  const writes: { record: string; to: Address; data: Hex }[] = [
    { record: `${vendor} addr`, to: vendorResolver, data: setAddrCall(vendor, addr) },
    { record: `${billing} ${ENDPOINT}`, to: billingResolver, data: setTextCall(billing, ENDPOINT, endpoint ?? "") },
    { record: `${billing} agent-registration`, to: billingResolver, data: setTextCall(billing, REG, registration ?? "") },
  ];
  const keys = [
    { label: "Treasurer", address: treasurer },
    { label: "Billing agent", address: agent },
  ];
  const rights = await Promise.all(
    keys.map(async (k) => ({
      ...k,
      can: await Promise.all(
        writes.map(async (w) => {
          const reason = await revertReason(publicClient as never, k.address, w.to, w.data);
          return { record: w.record, allowed: reason === null, reason };
        }),
      ),
    })),
  );

  return {
    vendor: { name: vendor, resolver: vendorResolver, addr, expectedAddr: treasurer, paymentPreference },
    billing: {
      name: billing,
      resolver: billingResolver,
      context,
      endpoint,
      registrationKey: REG,
      registration,
      verification: { ok: verification.ok, reason: verification.ok ? null : verification.reason, agentId: claim.agentId.toString(), owner: verification.owner },
    },
    rights,
  };
}

export async function GET(): Promise<Response> {
  try {
    return Response.json(await state());
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

type Action = "rotate" | "redirect" | "change-addr" | "restore-addr" | "clear-registration" | "restore-registration";

async function send(who: "TREASURER_PRIVATE_KEY" | "BILLING_AGENT_PRIVATE_KEY", to: Address, data: Hex, gas?: bigint) {
  const wallet = walletOf(accountOf(who));
  const hash = await wallet.sendTransaction({ to, data, ...(gas ? { gas } : {}) } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { txHash: hash, status: receipt.status };
}

async function run(action: Action) {
  const treasurer = accountOf("TREASURER_PRIVATE_KEY").address;
  const agent = accountOf("BILLING_AGENT_PRIVATE_KEY").address;
  switch (action) {
    case "rotate": {
      const current = (await text(billing, ENDPOINT)) ?? "";
      const next = current.includes("localhost")
        ? current.replace("localhost", "127.0.0.1")
        : current.includes("127.0.0.1")
          ? current.replace("127.0.0.1", "localhost")
          : current;
      const r = await send("BILLING_AGENT_PRIVATE_KEY", billingResolver, setTextCall(billing, ENDPOINT, next));
      return { ...r, signer: "Billing agent", message: `${ENDPOINT} set to ${next}` };
    }
    case "redirect": {
      const before = await vendorAddr();
      const data = setAddrCall(vendor, agent);
      const reason = await revertReason(publicClient as never, agent, vendorResolver, data);
      const r = await send("BILLING_AGENT_PRIVATE_KEY", vendorResolver, data, 150_000n);
      const after = await vendorAddr();
      const unchanged = isAddressEqual(before, after);
      return {
        ...r,
        signer: "Billing agent",
        message: `setAddress on ${vendor} ${r.status === "reverted" ? `reverted (${reason})` : "succeeded"}; addr ${unchanged ? "unchanged" : `changed to ${after}`}`,
      };
    }
    case "change-addr": {
      const to = accountOf("APPROVER_PRIVATE_KEY").address;
      const r = await send("TREASURER_PRIVATE_KEY", vendorResolver, setAddrCall(vendor, to));
      return { ...r, signer: "Treasurer", message: `${vendor} addr changed to ${to}` };
    }
    case "restore-addr": {
      const r = await send("TREASURER_PRIVATE_KEY", vendorResolver, setAddrCall(vendor, treasurer));
      return { ...r, signer: "Treasurer", message: `${vendor} addr restored to ${treasurer}` };
    }
    case "clear-registration": {
      const r = await send("TREASURER_PRIVATE_KEY", billingResolver, setTextCall(billing, REG, ""));
      return { ...r, signer: "Treasurer", message: "agent-registration record cleared" };
    }
    case "restore-registration": {
      const r = await send("TREASURER_PRIVATE_KEY", billingResolver, setTextCall(billing, REG, "1"));
      return { ...r, signer: "Treasurer", message: "agent-registration record set to 1" };
    }
  }
}

const ACTIONS = new Set<Action>(["rotate", "redirect", "change-addr", "restore-addr", "clear-registration", "restore-registration"]);

export async function POST(req: Request): Promise<Response> {
  const { action } = (await req.json().catch(() => ({}))) as { action?: Action };
  if (!action || !ACTIONS.has(action)) return Response.json({ error: "unknown action" }, { status: 400 });
  try {
    return Response.json({ action, ...(await run(action)) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
