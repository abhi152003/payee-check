import { normalize } from "viem/ens";

// ENS reads for Payee Check. resolveVendor, resolveAgent, verifyAgent and the
// ERC-7930 helpers land here in PER-184.

/** `billing.vendor.eth` -> `vendor.eth`. Throws for a top-level name. */
export function parentName(name: string): string {
  const normalised = normalize(name);
  const dot = normalised.indexOf(".");
  const parent = normalised.slice(dot + 1);
  if (dot === -1 || !parent.includes(".")) {
    throw new Error(`${name} has no parent below the TLD`);
  }
  return parent;
}
