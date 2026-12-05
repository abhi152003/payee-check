import { describe, expect, it } from "vitest";
import { dnsEncode, parentName } from "./index.js";

describe("dnsEncode", () => {
  it("matches the vector used in the Solidity tests", () => {
    expect(dnsEncode("billing.vendor.eth")).toBe("0x0762696c6c696e670676656e646f720365746800");
  });

  it("normalises first", () => {
    expect(dnsEncode("ETH")).toBe("0x0365746800");
  });
});

describe("parentName", () => {
  it("returns the vendor name for a billing subname", () => {
    expect(parentName("billing.vendor.eth")).toBe("vendor.eth");
  });

  it("normalises before splitting", () => {
    expect(parentName("Billing.Vendor.eth")).toBe("vendor.eth");
  });

  it("refuses a second-level name", () => {
    expect(() => parentName("vendor.eth")).toThrow();
  });
});
