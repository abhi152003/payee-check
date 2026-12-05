import { describe, expect, it } from "vitest";
import { movedEndpoint } from "./endpoint.js";

describe("movedEndpoint", () => {
  it("swaps between localhost and 127.0.0.1", () => {
    expect(movedEndpoint("http://localhost:3402/mcp")).toBe("http://127.0.0.1:3402/mcp");
    expect(movedEndpoint("http://127.0.0.1:3402/mcp")).toBe("http://localhost:3402/mcp");
  });

  it("toggles a rotated query on a hosted URL and moving twice returns the original", () => {
    const hosted = "https://payee-check-vendor.vercel.app/mcp";
    expect(movedEndpoint(hosted)).toBe(`${hosted}?rotated=1`);
    expect(movedEndpoint(movedEndpoint(hosted))).toBe(hosted);
  });
});
