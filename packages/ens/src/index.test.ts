import { describe, expect, it } from "vitest";
import { parentName } from "./index.js";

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
