import { type Hex, concat, erc20Abi, keccak256, parseEther, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { accountOf, keyOf, publicClient, usdc, walletOf } from "./chain";

export const USDC_TARGET = 14_875_000n;
export const ETH_TARGET = parseEther("0.006");

export function validSession(s: unknown): s is string {
  return typeof s === "string" && /^[a-z0-9-]{8,64}$/.test(s);
}

export function demoPayer(session: string) {
  const account = privateKeyToAccount(keccak256(concat([keyOf("PAYER_PRIVATE_KEY"), toHex(`web:${session}`)])));
  return { account, wallet: walletOf(account) };
}

export async function balances(address: Hex) {
  const [u, e] = await Promise.all([
    publicClient.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
    publicClient.getBalance({ address }),
  ]);
  return { usdc: u.toString(), eth: e.toString() };
}

export async function fund(session: string) {
  const { account } = demoPayer(session);
  const treasurer = walletOf(accountOf("TREASURER_PRIVATE_KEY"));
  const before = await balances(account.address);
  const txs: { label: string; txHash: Hex }[] = [];
  if (BigInt(before.usdc) < USDC_TARGET) {
    const h = await treasurer.writeContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "transfer",
      args: [account.address, USDC_TARGET - BigInt(before.usdc)],
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
    txs.push({ label: "fund USDC", txHash: h });
  }
  if (BigInt(before.eth) < ETH_TARGET) {
    const h = await treasurer.sendTransaction({ to: account.address, value: ETH_TARGET - BigInt(before.eth) });
    await publicClient.waitForTransactionReceipt({ hash: h });
    txs.push({ label: "fund ETH", txHash: h });
  }
  return { address: account.address, txs, ...(await balances(account.address)) };
}
