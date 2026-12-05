import { normalize } from "viem/ens";
import { required } from "@payee-check/config";
import { deployment, explorerTx, publicClient, walletFor } from "./lib/chain.js";
import { setAddrCall } from "@payee-check/ens";
import { revertReason } from "@payee-check/ens";

const agent = walletFor("BILLING_AGENT_PRIVATE_KEY");
const attacker = (process.argv[2] ?? walletFor("APPROVER_PRIVATE_KEY").account.address) as `0x${string}`;
const vendorResolver = required(deployment.resolvers.vendor, "resolvers.vendor");
const { vendor } = deployment.names;

const before = await publicClient.getEnsAddress({
  name: normalize(vendor),
  universalResolverAddress: deployment.ens.universalResolver,
});
console.log(`signer   ${agent.account.address} (billing agent key)`);
console.log(`target   ${vendor} addr, currently ${before}`);
console.log(`attempt  setAddress -> ${attacker}`);

const data = setAddrCall(vendor, attacker);
const reason = await revertReason(publicClient as never, agent.account.address, vendorResolver, data);
if (reason !== "EACUnauthorizedAccountRoles") {
  console.error(`FAIL expected EACUnauthorizedAccountRoles, eth_call gave ${reason ?? "success"}`);
  process.exit(1);
}

const hash = await agent.sendTransaction({ to: vendorResolver, data, gas: 150_000n } as never);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const after = await publicClient.getEnsAddress({
  name: normalize(vendor),
  universalResolverAddress: deployment.ens.universalResolver,
});

if (receipt.status !== "reverted" || after !== before) {
  console.error(`FAIL tx ${receipt.status}, addr now ${after}: ${explorerTx(hash)}`);
  process.exit(1);
}
console.log(`reverted ${reason}`);
console.log(`tx       ${explorerTx(hash)}`);
console.log(`${vendor} addr unchanged: ${after}`);
