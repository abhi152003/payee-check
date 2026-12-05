// PER-182: registers the billing agent in the Sepolia ERC-8004 Identity Registry,
// links it to billing.<vendor> with an ENSIP-25 text record, and publishes the
// vendor's ENSIP-31 payment-preference data record. The treasurer signs all of
// it: the agent's own key can't write agent-registration (PER-183). Safe to
// re-run: each step is skipped when the chain already matches.
//
//   pnpm --filter @payee-check/scripts register-agent

import { type Address, type Hex, parseEventLogs } from "viem";
import { normalize } from "viem/ens";
import { required, saveDeployment } from "@payee-check/config";
import {
  agentRegistrationKey,
  encodePaymentPreference,
  getEnsData,
  identityRegistryAbi,
  registrationFile,
  toDataUri,
} from "@payee-check/ens";
import { deployment, ensCtx, env, explorerTx, publicClient, walletFor } from "./lib/chain.js";
import { resolverAbi, setDataCall, setTextCall } from "./lib/resolver.js";
import { SEPOLIA_IDENTITY_REGISTRY, SEPOLIA_USDC } from "./lib/agent.js";

const treasurer = walletFor("TREASURER_PRIVATE_KEY");
const d = structuredClone(deployment);
const save = () => saveDeployment(env.CHAIN, d);
const { vendor, billing } = d.names;
const vendorResolver = required(d.resolvers.vendor, "resolvers.vendor") as Address;
const billingResolver = required(d.resolvers.billing, "resolvers.billing") as Address;
const ur = d.ens.universalResolver;

async function send(label: string, request: Parameters<typeof treasurer.writeContract>[0]): Promise<Hex> {
  const hash = await treasurer.writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${explorerTx(hash)}`);
  console.log(`  ${label}: ${explorerTx(hash)}`);
  return hash;
}

async function main() {
  d.erc8004.registry ??= SEPOLIA_IDENTITY_REGISTRY;
  d.tokens.usdc ??= SEPOLIA_USDC;
  const registry = d.erc8004.registry as Address;
  save();

  // 1. Agent identity
  let agentId: bigint;
  if (d.erc8004.agentId) {
    agentId = BigInt(d.erc8004.agentId);
    console.log(`agent: #${agentId} (exists)`);
  } else {
    const hash = await send("register agent", {
      address: registry,
      abi: identityRegistryAbi,
      functionName: "register",
      args: [""],
    } as never);
    const receipt = await publicClient.getTransactionReceipt({ hash });
    const [log] = parseEventLogs({ abi: identityRegistryAbi, eventName: "Registered", logs: receipt.logs });
    if (!log) throw new Error("Registered event missing");
    agentId = log.args.agentId;
    d.erc8004.agentId = agentId.toString();
    save();
    console.log(`agent: #${agentId}`);
  }

  // 2. Registration file pointing back at billing.<vendor>, stored on chain as a data URI
  const mcpEndpoint =
    (await publicClient.getEnsText({ name: normalize(billing), key: "agent-endpoint[mcp]", universalResolverAddress: ur })) ?? "";
  const uri = toDataUri(
    registrationFile({
      ensName: billing,
      description: `Billing agent for ${vendor}. Issues invoices; cannot change where the vendor is paid.`,
      claim: { chainId: d.chainId, registry, agentId },
      mcpEndpoint,
    }),
  );
  const current = await publicClient.readContract({ address: registry, abi: identityRegistryAbi, functionName: "tokenURI", args: [agentId] });
  if (current === uri) console.log("agentURI: up to date");
  else await send("set agentURI", { address: registry, abi: identityRegistryAbi, functionName: "setAgentURI", args: [agentId, uri] } as never);

  // 3. ENSIP-25 link on the ENS side
  const key = agentRegistrationKey(d.chainId, registry, agentId);
  const linked = await publicClient.getEnsText({ name: normalize(billing), key, universalResolverAddress: ur });
  if (linked) console.log(`${key}: set`);
  else
    await send(`set ${key}`, {
      address: billingResolver,
      abi: resolverAbi,
      functionName: "multicall",
      args: [[setTextCall(billing, key, "1")]],
    } as never);

  // 4. ENSIP-31 payment preference on the vendor name: Sepolia USDC first, then Sepolia ETH
  const pref = encodePaymentPreference([
    { chainId: d.chainId, token: d.tokens.usdc as Address },
    { chainId: d.chainId, token: null },
  ]);
  const currentPref = (await getEnsData(ensCtx, vendor, "payment-preference")) ?? "0x";
  if (currentPref.toLowerCase() === pref.toLowerCase()) console.log("payment-preference: up to date");
  else
    await send("set payment-preference", {
      address: vendorResolver,
      abi: resolverAbi,
      functionName: "multicall",
      args: [[setDataCall(vendor, "payment-preference", pref)]],
    } as never);

  save();
  console.log("\ndone; deployments file updated");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
