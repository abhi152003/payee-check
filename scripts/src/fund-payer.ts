import { type Hex, erc20Abi, formatEther, formatUnits, parseEther, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { requireEnv } from "@payee-check/config";
import { SEPOLIA_USDC } from "./lib/agent.js";
import { env, explorerTx, publicClient, walletFor } from "./lib/chain.js";

const USDC_TARGET = parseUnits("20", 6);
const ETH_TARGET = parseEther("0.02");

const treasurer = walletFor("TREASURER_PRIVATE_KEY");
const payer = privateKeyToAccount(requireEnv(env, "PAYER_PRIVATE_KEY") as Hex).address;

const [usdc, eth] = await Promise.all([
  publicClient.readContract({ address: SEPOLIA_USDC, abi: erc20Abi, functionName: "balanceOf", args: [payer] }),
  publicClient.getBalance({ address: payer }),
]);
console.log(`payer ${payer}: ${formatUnits(usdc, 6)} USDC, ${formatEther(eth)} ETH`);

if (usdc < USDC_TARGET) {
  const hash = await treasurer.writeContract({
    address: SEPOLIA_USDC,
    abi: erc20Abi,
    functionName: "transfer",
    args: [payer, USDC_TARGET - usdc],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`sent ${formatUnits(USDC_TARGET - usdc, 6)} USDC: ${explorerTx(hash)}`);
}

if (eth < ETH_TARGET) {
  const hash = await treasurer.sendTransaction({ to: payer, value: ETH_TARGET - eth });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`sent ${formatEther(ETH_TARGET - eth)} ETH: ${explorerTx(hash)}`);
}

if (usdc >= USDC_TARGET && eth >= ETH_TARGET) console.log("payer already funded");
