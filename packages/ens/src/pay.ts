import { type Address, isAddressEqual } from "viem";
import type { PaymentPreference } from "./erc7930.js";

export type Balance = { chainId: number; token: Address | null; balance: bigint };

export function pickPayment(
  preference: PaymentPreference[],
  balances: Balance[],
  required: (p: PaymentPreference) => bigint = () => 1n,
): (PaymentPreference & { balance: bigint }) | null {
  for (const p of preference) {
    const held = balances.find(
      (b) =>
        b.chainId === p.chainId &&
        (p.token === null ? b.token === null : b.token !== null && isAddressEqual(b.token, p.token)),
    );
    if (held && held.balance >= required(p)) return { ...p, balance: held.balance };
  }
  return null;
}
