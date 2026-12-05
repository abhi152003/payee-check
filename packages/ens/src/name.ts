import { normalize } from "viem/ens";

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

export function parentName(name: string): string {
  const normalised = normalize(name);
  const dot = normalised.indexOf(".");
  const parent = normalised.slice(dot + 1);
  if (dot === -1 || !parent.includes(".")) {
    throw new Error(`${name} has no parent below the TLD`);
  }
  return parent;
}
