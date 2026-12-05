// PER-183: gives the billing agent the right to write its own agent-endpoint[mcp]
// and agent-context text records on the billing resolver, and nothing else.
// Funds the agent with a little Sepolia ETH for gas. Safe to re-run: grants the
// agent already holds are skipped.
//
//   pnpm --filter @payee-check/scripts grant-roles

import { type Address, formatEther, parseEther } from "viem";
import { required } from "@payee-check/config";
import { deployment, explorerTx, publicClient, walletFor } from "./lib/chain.js";
import { AGENT_TEXT_KEYS, resolverAbi, textSetter } from "./lib/resolver.js";

const MIN_AGENT_BALANCE = parseEther("0.01");
const TOP_UP = parseEther("0.02");

const treasurer = walletFor("TREASURER_PRIVATE_KEY");
const agent = walletFor("BILLING_AGENT_PRIVATE_KEY").account.address;
const billingResolver = required(deployment.resolvers.billing, "resolvers.billing") as Address;

async function main() {
  console.log(`billing resolver ${billingResolver}`);
  console.log(`billing agent ${agent}\n`);

  const balance = await publicClient.getBalance({ address: agent });
  if (balance < MIN_AGENT_BALANCE) {
    const hash = await treasurer.sendTransaction({ to: agent, value: TOP_UP } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`  fund agent ${formatEther(TOP_UP)} ETH: ${explorerTx(hash)}`);
  } else {
    console.log(`fund agent: has ${formatEther(balance)} ETH (skipped)`);
  }

  for (const key of AGENT_TEXT_KEYS) {
    const setter = textSetter(key);
    const [, resource, role] = await publicClient.readContract({
      address: billingResolver,
      abi: resolverAbi,
      functionName: "decodeSetter",
      args: [setter],
    });
    const held = await publicClient.readContract({
      address: billingResolver,
      abi: resolverAbi,
      functionName: "hasRoles",
      args: [resource, role, agent],
    });
    if (held) {
      console.log(`grant setText ${key}: held (skipped)`);
      continue;
    }
    const hash = await treasurer.writeContract({
      address: billingResolver,
      abi: resolverAbi,
      functionName: "grantSetterRoles",
      args: [setter, agent],
    } as never);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`grant ${key} reverted: ${explorerTx(hash)}`);
    console.log(`  grant setText ${key}: ${explorerTx(hash)}`);
  }

  console.log("\ndone");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
