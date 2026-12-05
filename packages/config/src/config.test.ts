import { describe, expect, it } from "vitest";
import { loadConfig, loadDeployment, parseDeployment, parseEnv, required, requireEnv } from "./index.js";

describe("deployment", () => {
  it("loads the committed sepolia file", () => {
    const d = loadDeployment("sepolia");
    expect(d.chainId).toBe(11155111);
  });

  it("rejects a malformed address", () => {
    const d = loadDeployment("sepolia");
    expect(() =>
      parseDeployment({ ...d, contracts: { settlement: "0x123" } }),
    ).toThrow();
  });

  it("names the empty slot instead of defaulting", () => {
    expect(() => required(null, "contracts.settlement")).toThrow(/contracts.settlement/);
  });
});

describe("env", () => {
  it("treats empty strings as unset", () => {
    const env = parseEnv({ CHAIN: "sepolia", SEPOLIA_RPC_URL: "" });
    expect(env.SEPOLIA_RPC_URL).toBeUndefined();
    expect(() => requireEnv(env, "SEPOLIA_RPC_URL")).toThrow(/SEPOLIA_RPC_URL/);
  });

  it("adds a missing 0x to a private key", () => {
    const env = parseEnv({ PAYER_PRIVATE_KEY: "ab".repeat(32) });
    expect(env.PAYER_PRIVATE_KEY).toBe(`0x${"ab".repeat(32)}`);
  });

  it("rejects a bad private key", () => {
    expect(() => parseEnv({ PAYER_PRIVATE_KEY: "0xabc" })).toThrow();
  });

  it("loads config for the chain in env", () => {
    const { deployment } = loadConfig({ CHAIN: "sepolia" });
    expect(deployment.chainId).toBe(11155111);
  });
});
