import { type Address, type Hex, bytesToHex, getAddress, hexToBytes } from "viem";

const VERSION = 0x0001;
const CHAIN_TYPE_EIP155 = 0x0000;

export type InteropAddress = {
  chainType: number;
  chainRef: Hex;
  address: Hex;
};

function chainIdBytes(chainId: number | bigint): Uint8Array {
  let n = BigInt(chainId);
  if (n <= 0n) throw new Error(`bad chain id ${chainId}`);
  const out: number[] = [];
  while (n > 0n) {
    out.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  return Uint8Array.from(out);
}

export function encodeEvmAddress(chainId: number | bigint, address: Address): Hex {
  return encode(chainIdBytes(chainId), hexToBytes(address));
}

export function encodeEvmChain(chainId: number | bigint): Hex {
  return encode(chainIdBytes(chainId), new Uint8Array());
}

function encode(chainRef: Uint8Array, addr: Uint8Array): Hex {
  if (chainRef.length > 255 || addr.length > 255) throw new Error("ERC-7930 field too long");
  return bytesToHex(
    Uint8Array.from([
      VERSION >> 8,
      VERSION & 0xff,
      CHAIN_TYPE_EIP155 >> 8,
      CHAIN_TYPE_EIP155 & 0xff,
      chainRef.length,
      ...chainRef,
      addr.length,
      ...addr,
    ]),
  );
}

function readOne(bytes: Uint8Array, offset: number): [InteropAddress, number] {
  const need = (n: number) => {
    if (offset + n > bytes.length) throw new Error(`ERC-7930 entry truncated at byte ${offset}`);
  };
  need(5);
  const version = (bytes[offset]! << 8) | bytes[offset + 1]!;
  if (version !== VERSION) throw new Error(`unsupported ERC-7930 version ${version}`);
  const chainType = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
  const refLen = bytes[offset + 4]!;
  offset += 5;
  need(refLen + 1);
  const chainRef = bytes.slice(offset, offset + refLen);
  offset += refLen;
  const addrLen = bytes[offset]!;
  offset += 1;
  need(addrLen);
  const addr = bytes.slice(offset, offset + addrLen);
  offset += addrLen;
  return [{ chainType, chainRef: bytesToHex(chainRef), address: addrLen ? bytesToHex(addr) : "0x" }, offset];
}

export function decodeInteropAddress(value: Hex): InteropAddress {
  const bytes = hexToBytes(value);
  const [entry, end] = readOne(bytes, 0);
  if (end !== bytes.length) throw new Error("trailing bytes after ERC-7930 address");
  return entry;
}

export function evmChainId(entry: InteropAddress): number | null {
  if (entry.chainType !== CHAIN_TYPE_EIP155 || entry.chainRef === "0x") return null;
  return Number(BigInt(entry.chainRef));
}

export function agentRegistrationKey(registryChainId: number, registry: Address, agentId: bigint | string): string {
  const id = String(agentId);
  if (/[[\]]/.test(id)) throw new Error("agentId must not contain [ or ]");
  return `agent-registration[${encodeEvmAddress(registryChainId, registry)}][${id}]`;
}

export type PaymentPreference = {
  chainId: number;
  token: Address | null;
};

export function encodePaymentPreference(entries: PaymentPreference[]): Hex {
  const parts = entries.map((e) => (e.token ? encodeEvmAddress(e.chainId, e.token) : encodeEvmChain(e.chainId)));
  return `0x${parts.map((p) => p.slice(2)).join("")}`;
}

export function decodePaymentPreference(value: Hex): PaymentPreference[] {
  const bytes = hexToBytes(value);
  const out: PaymentPreference[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const [entry, next] = readOne(bytes, offset);
    offset = next;
    if (entry.chainRef === "0x") throw new Error("payment-preference entry has no chain");
    const chainId = evmChainId(entry);
    if (chainId === null) continue;
    if (entry.address !== "0x" && hexToBytes(entry.address).length !== 20) {
      throw new Error("EVM entry address must be 20 bytes");
    }
    out.push({ chainId, token: entry.address === "0x" ? null : getAddress(entry.address) });
  }
  return out;
}
