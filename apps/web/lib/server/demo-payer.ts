import { type Hex, concat, erc20Abi, keccak256, parseEther, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { accountOf, keyOf, publicClient, usdc, walletOf } from "./chain";

export const ETH_MIN = parseEther("0.002");
export const ETH_TOP_UP = parseEther("0.004");

export function validSession(s: unknown): s is string {
  return typeof s === "string" && /^[a-z0-9-]{8,64}$/.test(s);
}

export function demoPayer(session: string) {
  const account = privateKeyToAccount(keccak256(concat([keyOf("PAYER_PRIVATE_KEY"), toHex(`web:${session}`)])));
  return { account, wallet: walletOf(account) };
}

const usdcOf = (a: Hex) =>
  publicClient.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [a] });

export async function balances(address: Hex) {
  const [u, e] = await Promise.all([usdcOf(address), publicClient.getBalance({ address })]);
  return { usdc: u.toString(), eth: e.toString() };
}

async function until(check: () => Promise<boolean>) {
  for (let i = 0; i < 8 && !(await check()); i++) await new Promise((r) => setTimeout(r, 2500));
}

export const treasurerUsdc = () => usdcOf(accountOf("TREASURER_PRIVATE_KEY").address);

export async function ensureFunds(session: string, amount: bigint) {
  const { account } = demoPayer(session);
  const treasurer = walletOf(accountOf("TREASURER_PRIVATE_KEY"));
  const [u, e] = await Promise.all([usdcOf(account.address), publicClient.getBalance({ address: account.address })]);
  const steps: { label: string; txHash: Hex }[] = [];
  if (u < amount) {
    const h = await treasurer.writeContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "transfer",
      args: [account.address, amount - u],
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
    steps.push({ label: "treasurer funds demo payer", txHash: h });
    await until(async () => (await usdcOf(account.address)) >= amount);
  }
  if (e < ETH_MIN) {
    const h = await treasurer.sendTransaction({ to: account.address, value: ETH_TOP_UP });
    await publicClient.waitForTransactionReceipt({ hash: h });
    steps.push({ label: "treasurer sends gas", txHash: h });
    await until(async () => (await publicClient.getBalance({ address: account.address })) >= ETH_MIN);
  }
  return steps;
}
