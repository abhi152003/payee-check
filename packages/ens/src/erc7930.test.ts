import { describe, expect, it } from "vitest";
import {
  agentRegistrationKey,
  decodeInteropAddress,
  decodePaymentPreference,
  encodeEvmAddress,
  encodeEvmChain,
  encodePaymentPreference,
} from "./erc7930.js";

// Test vectors are the examples in ENSIP-25 and ENSIP-31.
const USDC_MAINNET = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ENSIP31_EXAMPLE =
  "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100";

describe("ERC-7930", () => {
  it("encodes the ENSIP-25 registry example", () => {
    expect(encodeEvmAddress(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432")).toBe(
      "0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432",
    );
  });

  it("encodes a multi-byte chain id", () => {
    expect(encodeEvmAddress(8453, USDC_BASE)).toBe("0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913");
    expect(encodeEvmChain(11155111)).toBe("0x0001000003aa36a700");
  });

  it("round-trips a single address", () => {
    const d = decodeInteropAddress(encodeEvmAddress(11155111, USDC_MAINNET));
    expect(d.chainRef).toBe("0xaa36a7");
    expect(d.address).toBe(USDC_MAINNET.toLowerCase());
  });
});

describe("ENSIP-25", () => {
  it("builds the example key", () => {
    expect(agentRegistrationKey(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432", 167n)).toBe(
      "agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]",
    );
  });
});

describe("ENSIP-31", () => {
  const entries = [
    { chainId: 1, token: USDC_MAINNET },
    { chainId: 8453, token: USDC_BASE },
    { chainId: 1, token: null },
  ] as const;

  it("encodes the spec example (62 bytes)", () => {
    const v = encodePaymentPreference([...entries]);
    expect(v).toBe(ENSIP31_EXAMPLE);
    expect((v.length - 2) / 2).toBe(62);
  });

  it("decodes the spec example in order", () => {
    expect(decodePaymentPreference(ENSIP31_EXAMPLE)).toEqual(entries);
  });

  it("treats an empty record as no preference", () => {
    expect(decodePaymentPreference("0x")).toEqual([]);
  });

  it("rejects the whole record when one entry is truncated", () => {
    expect(() => decodePaymentPreference(ENSIP31_EXAMPLE.slice(0, -2) as `0x${string}`)).toThrow(/truncated/);
  });

  it("rejects an unknown version", () => {
    expect(() => decodePaymentPreference("0x0002000001010100")).toThrow(/version/);
  });
});
