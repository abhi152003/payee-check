import type { Address, Hex } from "viem";
import type { PayResult, PrepareResponse, PreparedView } from "./types";

export type FixtureName = "worst" | "empty" | "one" | "huge";
export const FIXTURES: FixtureName[] = ["worst", "empty", "one", "huge"];

const A = (n: string) => `0x${n.padStart(40, "0")}` as Address;
const H = (n: string) => `0x${n.padStart(64, "0")}` as Hex;

const LONG_VENDOR = "northwind-industries-holdings-international.eth";
const LONG_BILLING = `accounts-receivable-and-collections.${LONG_VENDOR}`;

const base = (over: Partial<PreparedView>): PreparedView => ({
  swap: null,
  billingName: LONG_BILLING,
  vendorName: LONG_VENDOR,
  agent: {
    mcpEndpoint:
      "https://billing-agent.northwind-industries-holdings-international.example.com/api/v2/tenants/eu-west-1/mcp?rotated=1",
    context: "",
    agentId: "1284567",
    registry: A("8004a818bfb912233c491871b3d84c89a494bd9e"),
    owner: null,
  },
  invoice: {
    id: "INV-2026-11-000123-EU-WEST-1",
    vendor: LONG_VENDOR,
    issuer: LONG_BILLING,
    dueDate: "2026-12-31",
    amount: "1284567.891234",
    token: { symbol: "USDC", address: A("1c7d4b196cb0c7b01d743fbc6116a902379c7238"), decimals: 6 },
    lineItems: [
      {
        description:
          "Enterprise API usage, November 2026 (EU West region, overage above 10,000,000 requests billed at tiered pricing per the Master Services Agreement §4.2)",
        quantity: 1284,
        unitPrice: "999.999999",
      },
      { description: "X", quantity: 1, unitPrice: "0.000001" },
      { description: "Priorytetowe wsparcie — Łódź office, Zażółć gęślą jaźń", quantity: 12, unitPrice: "1250.00" },
    ],
    notes:
      "Zahlung bitte innerhalb von 30 Tagen. Payment by wire is no longer accepted; settle on chain only. Questions: bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    payTo: "0x000000000000000000000000000000000BAdBEEF",
  },
  payout: A("5bc6f16ca189d3c8d3fbaf367611fb04a0b7b309"),
  paymentPreference: null,
  conflicts: [
    {
      field: "payTo",
      invoiceSays: "0x000000000000000000000000000000000BAdBEEF",
      using: "0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309",
      note: `ignored; paying the address ${LONG_VENDOR} resolves to on ENS`,
    },
    {
      field: "settlement",
      invoiceSays: "0xDf81b725F0022990490B5dDe8EA2D4Af6aD57b58",
      using: "0xCd19a6ED57422851F03BA5e7A7B63704A9bAEB7f",
      note: "ignored; using the payer's configured settlement contract",
    },
  ],
  approval: {
    invoiceId: H("d8cfa05a5abbf6550eea65d446fb2b01f81c661d406f3653a8c4f8c6d8c79bc7"),
    vendorName: "0x2b6e6f72746877696e642d696e647573747269657300" as Hex,
    recipient: A("5bc6f16ca189d3c8d3fbaf367611fb04a0b7b309"),
    token: A("1c7d4b196cb0c7b01d743fbc6116a902379c7238"),
    amount: "1284567891234",
    expiry: "1796468596",
    payer: A("14f2fe6f93dd13e3dcd64f31b052c727eced1d3c"),
  },
  settlement: A("cd19a6ed57422851f03ba5e7a7b63704a9baeb7f"),
  chainId: 11155111,
  ...over,
});

const steps = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    label: ["treasurer funds demo payer", "treasurer sends gas", "set approver", "approve token"][i % 4] ?? "step",
    txHash: H(`${i + 1}abc`),
  }));

export function payFixture(name: FixtureName): {
  prep: PrepareResponse;
  result: PayResult | null;
  refusal: PrepareResponse;
  demo: { address: Address; usdc: string; eth: string };
} {
  const huge = name === "huge";
  const prepared =
    name === "empty"
      ? base({ invoice: { ...base({}).invoice, lineItems: [], notes: undefined, payTo: undefined }, conflicts: [] })
      : name === "one"
        ? base({
            billingName: "billing.a.eth",
            vendorName: "a.eth",
            invoice: { ...base({}).invoice, id: "1", lineItems: [{ description: "Support", quantity: 1, unitPrice: "1" }], notes: undefined },
            approval: { ...base({}).approval, amount: "1" },
            conflicts: [],
          })
        : huge
          ? base({
              invoice: {
                ...base({}).invoice,
                lineItems: Array.from({ length: 1000 }, (_, i) => ({
                  description: `Metered call batch ${i + 1}`,
                  quantity: 1000 + i,
                  unitPrice: "0.000125",
                })),
              },
            })
          : base({});
  return {
    prep: { ok: true, prepared },
    refusal: {
      ok: false,
      code: "AGENT_UNVERIFIED",
      message: `${LONG_BILLING} failed the ENSIP-25 check, so no invoice was fetched: ${LONG_BILLING} does not attest agent #1284567 (no agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][1284567] record)`,
    },
    result: name === "empty" || huge ? null : { ok: true, txHash: H("feed"), steps: steps(name === "one" ? 1 : 4) },
    demo: {
      address: A("076eb2d3a1f8c9e5b4a7c6d2e1f0a9b8c748844e"),
      usdc: name === "empty" ? "0" : "1284567891234",
      eth: name === "empty" ? "0" : "12345678901234567890",
    },
  };
}

export function vendorFixture(name: FixtureName) {
  const empty = name === "empty";
  const logLen = name === "huge" ? 60 : name === "one" ? 1 : empty ? 0 : 12;
  return {
    state: {
      vendor: {
        name: empty ? "a.eth" : LONG_VENDOR,
        resolver: A("eef521a77890af6fa667d5005564b2cb9d7ef4bb"),
        addr: A("da9a61be435c371496f864885031de689f1dc163"),
        expectedAddr: A("5bc6f16ca189d3c8d3fbaf367611fb04a0b7b309"),
        paymentPreference: empty
          ? null
          : "malformed: entry 2 has an unknown ERC-7930 chain type 0x0002 (expected 0x0000 for EVM chains), so the whole record is void",
      },
      billing: {
        name: empty ? "billing.a.eth" : LONG_BILLING,
        resolver: A("6f5d6fc15464f81a5e2b25595db977ae77f55e89"),
        context: empty
          ? null
          : "# Billing agent\n\nI issue invoices and report invoice status for Northwind Industries Holdings International over MCP. I cannot change where Northwind is paid: payouts always go to the address on northwind-industries-holdings-international.eth. For disputes contact bartholomew.fitzgerald@northwind-industries-holdings.example.com. Wir antworten innerhalb von 24 Stunden.",
        endpoint: empty
          ? null
          : "https://billing-agent.northwind-industries-holdings-international.example.com/api/v2/tenants/eu-west-1/mcp?rotated=1",
        registrationKey: "agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][1284567]",
        registration: empty ? null : "1",
        verification: {
          ok: false,
          reason: `${LONG_BILLING} does not attest agent #1284567 (no agent-registration record)`,
          agentId: "1284567",
          owner: null,
        },
      },
      rights: [
        { label: "Treasurer", address: A("5bc6f16ca189d3c8d3fbaf367611fb04a0b7b309") },
        { label: "Accounts receivable billing agent (EU West)", address: A("df6d588c83ddccc05cd01cdf331f8e1623c72512") },
      ].map((k, ki) => ({
        ...k,
        can: [
          `${LONG_VENDOR} addr`,
          `${LONG_BILLING} agent-endpoint[mcp]`,
          `${LONG_BILLING} agent-registration`,
        ].map((record, ri) => ({ record, allowed: ki === 0 || ri === 1, reason: ki === 0 || ri === 1 ? null : "EACUnauthorizedAccountRoles" })),
      })),
    },
    log: Array.from({ length: logLen }, (_, i) => ({
      action: "redirect" as const,
      txHash: H(`${i + 100}`),
      status: i % 3 === 0 ? "reverted" : "success",
      signer: i % 2 ? "Billing agent" : "Treasurer",
      message: `setAddress on ${LONG_VENDOR} reverted (EACUnauthorizedAccountRoles(0x6f5d6fc15464f81a5e2b25595db977ae77f55e89, 0x0000000000000000000000000000000000000000000000000000000000000010)); addr unchanged`,
    })),
  };
}
