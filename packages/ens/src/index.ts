import { normalize } from "viem/ens";

// ENS reads for Payee Check. resolveVendor, resolveAgent, verifyAgent and the
// ERC-7930 helpers land here in PER-184.

/**
 * DNS wire-format encoding (`billing.vendor.eth` -> 0x0762696c6c696e67...00).
 * ENSv2 PermissionedResolver setters and `resolve()` take names in this form.
 */
export function dnsEncode(name: string): `0x${string}` {
  const labels = normalize(name).split(".");
  const bytes: number[] = [];
  for (const label of labels) {
    const encoded = new TextEncoder().encode(label);
    if (encoded.length === 0 || encoded.length > 255) throw new Error(`bad label in ${name}`);
    bytes.push(encoded.length, ...encoded);
  }
  bytes.push(0);
  return `0x${bytes.map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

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

export * from "./erc7930.js";
