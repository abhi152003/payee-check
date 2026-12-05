import { type Hex, erc20Abi, formatEther, parseAbi, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { required, requireEnv } from "@payee-check/config";
import { deployment, env, explorerTx, publicClient, walletFor } from "./lib/chain.js";

const target = parseEther(process.argv[2] ?? "0.001");
const weth = required(deployment.tokens.weth, "tokens.weth");
const payer = walletFor("PAYER_PRIVATE_KEY");
const address = privateKeyToAccount(requireEnv(env, "PAYER_PRIVATE_KEY") as Hex).address;

const held = await publicClient.readContract({ address: weth, abi: erc20Abi, functionName: "balanceOf", args: [address] });
console.log(`payer ${address}: ${formatEther(held)} WETH`);
if (held >= target) {
  console.log("payer already holds enough WETH");
} else {
  const hash = await payer.writeContract({
    address: weth,
    abi: parseAbi(["function deposit() payable"]),
    functionName: "deposit",
    value: target - held,
  } as never);
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`wrapped ${formatEther(target - held)} ETH into WETH: ${explorerTx(hash)}`);
}
