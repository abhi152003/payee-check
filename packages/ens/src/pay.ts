import { type Address, isAddressEqual } from "viem";
import type { PaymentPreference } from "./erc7930.js";

export type Balance = { chainId: number; token: Address | null; balance: bigint };

/**
 * First entry in the vendor's ENSIP-31 list that the payer can pay with.
 * `required` gives the amount needed for an entry, in that asset's units;
 * by default any non-zero balance counts. Returns null when the payer holds
 * none of the listed assets: that's a result for the caller to act on, not an error.
 */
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
