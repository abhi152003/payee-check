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
pnpm test
pnpm test:contracts
```

## Sepolia setup

```bash
pnpm --filter @payee-check/scripts setup-names          # names, resolvers, starting records
pnpm --filter @payee-check/scripts check-names
pnpm --filter @payee-check/scripts grant-roles          # billing agent's scoped rights
pnpm --filter @payee-check/scripts check-scoped-rights
```

All four are safe to re-run.

## Billing agent rights

The billing agent's key can set two text records, `agent-endpoint[mcp]` and
`agent-context`, on the billing resolver only. It holds no role on the vendor
resolver, so it can't change where the vendor is paid, and it can't change its
own address record either.

ENSv2 resolver roles are scoped by record key, not by name: a role covers that
key on every name the resolver serves. That's why `billing.<vendor>` has its own
resolver. `check-scoped-rights` sends one allowed write and four forbidden ones
from the agent key; the forbidden ones revert with `EACUnauthorizedAccountRoles`.
