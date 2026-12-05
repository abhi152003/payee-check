import { normalize } from "viem/ens";
import { required } from "@payee-check/config";
import { deployment, env, explorerTx, publicClient, walletFor } from "./lib/chain.js";
import { setTextCall } from "./lib/resolver.js";

const KEY = "agent-endpoint[mcp]";
const agent = walletFor("BILLING_AGENT_PRIVATE_KEY");
const billingResolver = required(deployment.resolvers.billing, "resolvers.billing");
const { billing } = deployment.names;
const next = process.argv[2] ?? `http://localhost:${env.VENDOR_AGENT_PORT}/mcp`;

if (!/^https?:\/\//.test(next)) {
  console.error(`not an http(s) URL: ${next}`);
  process.exit(1);
}

const current = await publicClient.getEnsText({
  name: normalize(billing),
  key: KEY,
  universalResolverAddress: deployment.ens.universalResolver,
});
console.log(`signer   ${agent.account.address} (billing agent key)`);
console.log(`current  ${KEY} = ${current ?? "unset"}`);

if (current === next) {
  console.log("already set; nothing to do");
  process.exit(0);
}

const hash = await agent.sendTransaction({ to: billingResolver, data: setTextCall(billing, KEY, next) } as never);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (receipt.status !== "success") {
  console.error(`reverted: ${explorerTx(hash)}`);
  process.exit(1);
}
console.log(`new      ${KEY} = ${next}`);
console.log(`tx       ${explorerTx(hash)}`);
