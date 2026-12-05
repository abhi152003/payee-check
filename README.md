# Payee Check

Pay a vendor's agent by ENS name. The vendor's billing agent can speak for the vendor but cannot redirect the vendor's money, and a payment approved for one address cannot settle to another.

ETHGlobal Agentic Markets, ENS track. Work in progress.

## Layout

| Path | What |
| -- | -- |
| `contracts/` | Foundry: `PayeeSettlement`, `EnsAddrReader`, tests, deploy scripts |
| `packages/config` | Loads `deployments/<chain>.json` and `.env`; every app reads names and addresses from here |
| `packages/ens` | ENS reads: vendor payout address, agent records, ENSIP-25 / ENSIP-31 helpers |
| `apps/vendor-agent` | MCP server for `billing.<vendor>` |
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
