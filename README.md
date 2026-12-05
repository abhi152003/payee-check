# Payee Check

Pay a vendor's agent by ENS name. The vendor's billing agent can speak for the vendor but cannot redirect the vendor's money, and a payment approved for one address cannot settle to another.

ETHGlobal Agentic Markets, ENS track.

Live demo on Sepolia: https://payee-check-web.vercel.app (pay page) and
https://payee-check-web.vercel.app/vendor (records and demo buttons). The
billing agent's MCP server is hosted at https://payee-check-vendor.vercel.app/mcp,
and `agent-endpoint[mcp]` on `billing.payeecheck-vendor.eth` points there.

## Layout

| Path | What |
| -- | -- |
| `contracts/` | Foundry: `PayeeSettlement`, `EnsAddrReader`, tests, deploy scripts |
| `packages/config` | Loads `deployments/<chain>.json` and `.env`; every app reads names and addresses from here |
| `packages/ens` | ENS reads: vendor payout address, agent records, ENSIP-25 / ENSIP-31 helpers |
| `apps/vendor-agent` | MCP server for `billing.<vendor>` |
| `apps/vendor-host` | Next.js wrapper that hosts the vendor MCP server on Vercel |
| `apps/payer-agent` | Headless pay-by-name flow |
| `apps/web` | Next.js UI |
| `scripts/` | Name setup, role grants, `pnpm demo` |
| `deployments/` | Names, resolvers and contract addresses per chain |

## Setup

Needs Node 22+, pnpm and Foundry.

```bash
cp .env.example .env   # fill in RPC URL and four test keys
pnpm install
cd contracts && forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts && cd ..
pnpm test              # offline unit tests
pnpm test:contracts
pnpm test:int          # reads our real Sepolia names
```

## ENS library

`packages/ens` holds every ENS read the apps make. The functions take an
`EnsContext` (a viem client and the Universal Resolver address) and return
plain objects.

- `resolveVendor(ctx, name)`: payout address, decoded `payment-preference`
  (`null` when none is published) and resolver
- `resolveAgent(ctx, name, claims)`: `agent-context`, `agent-endpoint[mcp]`,
  and whether each given ERC-8004 entry is attested. ENSIP-25 keys can't be
  listed, so the caller supplies the entries to check
- `verifyAgent(ctx, name, claim)`: `{ ok: true }` only if the ENS name and the
  ERC-8004 entry point at each other, otherwise `{ ok: false, reason }`
- `pickPayment(preference, balances)`: the first listed asset the payer can pay with

A missing name or record throws `EnsError` with code `NO_RESOLVER`,
`MISSING_RECORD` or `MALFORMED_RECORD`. The library never falls back to a
default value.

## Sepolia setup

```bash
pnpm --filter @payee-check/scripts setup-names          # names, resolvers, starting records
pnpm --filter @payee-check/scripts check-names
pnpm --filter @payee-check/scripts grant-roles          # billing agent's scoped rights
pnpm --filter @payee-check/scripts check-scoped-rights
pnpm --filter @payee-check/scripts register-agent       # ERC-8004 entry, ENSIP-25 link, ENSIP-31 record
pnpm --filter @payee-check/scripts check-agent
```

All of these are safe to re-run.

## Billing agent rights

The billing agent's key can set two text records, `agent-endpoint[mcp]` and
`agent-context`, on the billing resolver only. It holds no role on the vendor
resolver, so it can't change where the vendor is paid, and it can't change its
own address record either.

ENSv2 resolver roles are scoped by record key, not by name: a role covers that
key on every name the resolver serves. That's why `billing.<vendor>` has its own
resolver. `check-scoped-rights` sends one allowed write and four forbidden ones
from the agent key; the forbidden ones revert with `EACUnauthorizedAccountRoles`.

## Vendor billing agent

`apps/vendor-agent` is the MCP server that answers for `billing.<vendor>`. It
uses the official MCP TypeScript SDK over stateless Streamable HTTP, so it can
be hosted as is.

- `get_invoice(id)`: amount, token, due date and line items for INV-001 to
  INV-003. The invoices are synthetic, live in `apps/vendor-agent/data/invoices.json`
  and never go on chain. INV-003 carries a different payout address in its body
  (demo case 4); the payer must ignore it and pay what ENS resolves to
- `invoice_status(id)`: `paid` or `unpaid`, read from the settlement contract's
  `Settled` events

```bash
pnpm --filter @payee-check/vendor-agent start              # http://localhost:3402/mcp
pnpm --filter @payee-check/scripts rotate-endpoint [url]   # agent key sets agent-endpoint[mcp]
pnpm --filter @payee-check/scripts try-redirect            # agent key tries the vendor addr; reverts
pnpm --filter @payee-check/scripts check-vendor-agent      # resolves the endpoint from ENS and calls it
```

`agent-endpoint[mcp]` on Sepolia points at the hosted server,
`https://payee-check-vendor.vercel.app/mcp`. After rotating, re-run
`register-agent` so the ERC-8004 registration file lists the same endpoint.

`apps/vendor-host` serves the same MCP server from a Next.js route
(`/mcp`, plus `/health`), so it runs on Vercel without a long-lived process:

```bash
pnpm --filter @payee-check/vendor-host dev   # http://localhost:3402/mcp
```

## Payer agent

`apps/payer-agent` pays an invoice from a billing agent's ENS name. The payout
address always comes from ENS, never from the invoice.

```bash
pnpm --filter @payee-check/scripts fund-payer                                    # treasurer tops the payer up to 20 USDC and 0.02 ETH
pnpm --filter @payee-check/payer-agent pay billing.payeecheck-vendor.eth INV-001 # prints the approval, asks y/N
pnpm --filter @payee-check/payer-agent pay billing.payeecheck-vendor.eth INV-003 --dry-run
```

The billing agent's ERC-8004 claim comes from `deployments/sepolia.json` and
is checked against ENS before any invoice is fetched.

Options: `--yes` skips the prompt, `--dry-run` stops before signing,
`--expiry-minutes N` sets the approval expiry (default 60). It needs
`PAYER_PRIVATE_KEY` and `APPROVER_PRIVATE_KEY` in `.env`, and the vendor agent
running at the endpoint ENS points to.

INV-001 settled on Sepolia against the first settlement contract:
[0xb857f1b9…](https://sepolia.etherscan.io/tx/0xb857f1b91114ece367fd99c64179b77ce39b47ebfe2cb4de5444348cc0c5f1f7).

### Paying with WETH through Uniswap

The payer can hold WETH and still pay a USDC invoice. The vendor receives
the token its `payment-preference` names, at the address its ENS name
resolves to; the payer only spends WETH.

```bash
pnpm --filter @payee-check/scripts wrap-eth 0.001                                     # wraps ETH into WETH for the payer key
pnpm --filter @payee-check/payer-agent pay billing.payeecheck-vendor.eth INV-001 --pay-with weth
```

The payer agent quotes Uniswap v3 QuoterV2 at every fee tier, takes the
cheapest pool, and caps the input at the quote plus `--slippage-bps`
(default 100, so 1%). The approver signs a `SwapApproval` that covers the
invoice and the swap terms, and `settleWithSwap` delivers the exact invoice
amount to the vendor through SwapRouter02, then refunds the unused input.

INV-001 paid this way on Sepolia:
[0x268a6b8d…](https://sepolia.etherscan.io/tx/0x268a6b8d11d719cc04c6b12bf9bc18a326ffdeb68f049157e71a54ba9415d5d3).
The vendor received 2.5 USDC; the payer spent 0.0000534 WETH and got the
0.00000053 WETH buffer back.

Refusals print a code and a reason, for example:

```
Refused [ALREADY_PAID]: INV-001 is already settled by 0x14f2…1D3c
Refused [INVOICE_NOT_FOUND]: No invoice INV-404. Known invoices: INV-001, INV-002, INV-003
Refused [NOT_A_BILLING_NAME]: payeecheck-vendor.eth is not a billing agent name; ...
Refused [ENS_RECORD]: nobody.payeecheck-vendor.eth: "agent-context" is not set
```

## Demo

```bash
pnpm demo                                        # add --save to write docs/demo-run.md
```

It talks to whatever endpoint ENS points to, which is the hosted server, so
nothing needs to run locally. To use a local server instead, start it and
point `agent-endpoint[mcp]` at it with `rotate-endpoint`.

Runs all five cases on Sepolia and prints a pass or fail line with an explorer
link for each. It restores the state it changes, so it can be run back to back.
Latest output: [docs/demo-run.md](docs/demo-run.md).

1. Allowed: verified agent, INV-001 paid to the vendor's ENS address
2. The agent key can move its MCP endpoint, but `setAddress` on the vendor
   reverts
3. Stale approval: the vendor address changes after signing, `settle` reverts
   with `AddressChanged` and no USDC moves
4. INV-003's `payTo` is reported and ignored; only the ENS address is paid
5. With the `agent-registration` record cleared, the payer refuses before
   fetching any invoice

## Web app

```bash
pnpm dev   # http://localhost:3000; add -- --port 3010 if 3000 is taken
```

- **Pay** (`/`): enter a billing name and invoice ID. Shows the ENSIP-25
  check, the invoice, the payout address from ENS, the token from
  `payment-preference`, and any conflict with the invoice body. "Approve and
  pay" signs the EIP-712 approval and settles. If the vendor address changed
  after the approval, it shows the approved and current address side by side
  and asks for a fresh review.
- **Vendor** (`/vendor`): live records for the vendor and billing names, an
  eth_call check of which key can write which record, and buttons for demo
  cases 2, 3 and 5.

The payer is either a **demo payer** (a per-browser key derived on the
server and funded by the treasurer for the exact shortfall when it pays, with
the server-held approver key signing) or **your wallet**, which signs the approval and sends the
transactions itself. Keys never reach the browser.

To show all five cases: pay INV-001 (case 1); run the agent buttons on
`/vendor` (case 2); check INV-002, change the vendor address on `/vendor` in a
second tab, then approve (case 3) and restore it; check INV-003 (case 4);
clear the `agent-registration` record and check any invoice (case 5), then
restore it.

## Hosting

Both apps run on Vercel as two projects from this repo:

| Project | Root directory | URL |
| -- | -- | -- |
| `payee-check-web` | `apps/web` | https://payee-check-web.vercel.app |
| `payee-check-vendor` | `apps/vendor-host` | https://payee-check-vendor.vercel.app |

Both use the Next.js preset, Node 24 and `next build --webpack`. The web
project holds `SEPOLIA_RPC_URL` and the four keys as sensitive server-side
environment variables; the vendor project needs only the RPC URL. Deploy from
the repo root so the workspace packages are uploaded too (`.vercelignore`
keeps `.env`, `contracts/` and build output out):

```bash
vercel link --yes --project payee-check-vendor && vercel deploy --prod
vercel link --yes --project payee-check-web && vercel deploy --prod
```

The `/vendor` buttons and the demo payer spend testnet funds from server-held
keys with no sign-in. That is fine for a Sepolia demo; every change has a
restore button, and the demo payer is only funded for the invoice it pays.

## Settlement contract

`PayeeSettlement` pays a vendor only if its ENS name still resolves to the
address the payer's approver signed for. If the address record changed after
approval, the payment reverts and no funds move. Full behaviour is in
[docs/design-notes.md](docs/design-notes.md).

- Sepolia: `0xCd19a6ED57422851F03BA5e7A7B63704A9bAEB7f`, verified on
  [Sourcify](https://sourcify.dev/#/lookup/0xCd19a6ED57422851F03BA5e7A7B63704A9bAEB7f).
  It adds `settleWithSwap`. The first deployment,
  `0xDf81b725F0022990490B5dDe8EA2D4Af6aD57b58`, had `settle` only; earlier
  demo runs link to it
- Not audited. Get an audit before any mainnet deployment

```bash
cd contracts
forge test                                    # unit, fuzz, invariant and Sepolia fork tests
forge script script/DeployPayeeSettlement.s.sol --rpc-url sepolia --account <keystore> --broadcast
```

The deploy script writes the address to `deployments/sepolia.json`. The Sepolia
deployment used the treasurer key from `.env`, which is acceptable for a
testnet only; use an encrypted Foundry keystore anywhere else.

## Specs followed

ENSIP-25 and ENSIP-31 are drafts, so the versions we follow are pinned here. They
are the texts as published on 5 December 2026.

- [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) Identity Registry: the public
  Sepolia deployment `0x8004A818BFB912233c491871b3d84c89A494BD9e` (AgentIdentity
  2.0.0). The billing agent is #11689, and its registration file is stored on
  chain as a base64 `data:` URI, with an `ENS` service pointing at `billing.<vendor>`
- [ENSIP-25](https://docs.ens.domains/ensip/25) (draft, created 2 October 2025):
  `agent-registration[<ERC-7930 registry>][<agentId>]` = `"1"` on `billing.<vendor>`
- [ENSIP-31](https://docs.ens.domains/ensip/31) (draft, created 10 September 2026):
  `payment-preference` data record on the vendor name, Sepolia USDC first, then
  Sepolia ETH. A malformed entry voids the whole record
- [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) version 1, EVM chains only.
  The encoders live in `packages/ens/src/erc7930.ts` and are tested against the
  examples in ENSIP-25 and ENSIP-31
