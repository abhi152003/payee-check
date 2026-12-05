# Design notes

The code base has no comments. Anything that needs explaining lives here or in
the README.

## Contracts

### EnsAddrReader (`contracts/src/lib/EnsAddrReader.sol`)

Resolves an ENSv2 name's ETH address (coin type 60) entirely on chain.

- It walks the registry tree from the root (TLD towards leaf) and keeps the
  deepest resolver it finds. This is the same longest-suffix rule as
  UniversalResolverV2 `findResolver`.
- It asks that resolver for `addr(node)` through `resolve(name, data)`.
  PermissionedResolver has no plain `addr(bytes32)` getter.
- It reverts rather than return zero, so a caller can never pay `address(0)`:
  - `NoResolver`: there's no resolver anywhere on the path. This covers
    unregistered and expired names, since an expired name's `getResolver`
    returns zero.
  - `ResolveFailed`: the resolver reverted. This includes `OffchainLookup`;
    contracts can't follow CCIP-Read, so off-chain records are refused.
  - `NoAddress`: the record is empty.
- `splitLabels` rejects malformed DNS names with `InvalidDnsName`.

### PayeeSettlement (`contracts/src/PayeeSettlement.sol`)

Pays a vendor only if its ENS name still resolves to the address a human
approved. Hackathon build on Sepolia, not audited. Get an audit before any
mainnet deployment. Security contact: the repository's issue tracker.

- The payer's approver signs an EIP-712 `Approval`, with domain
  `PayeeSettlement` version `1`. The fields are:
  - `invoiceId`
  - `vendorName`: the DNS-encoded name, hashed as `keccak256(bytes)` in the
    struct hash
  - `recipient`
  - `token`
  - `amount`
  - `expiry`
  - `payer`
- `setApprover(approver)` lets a payer name who signs for them. If none is
  set, the payer signs for itself. Signatures go through OpenZeppelin
  `SignatureChecker`, so smart-account approvers (ERC-1271) work too.
- Anyone may submit `settle`. Funds only ever move from `approval.payer`, who
  must have approved the contract for the token.
- Check order is cheapest first: `Expired`, `AlreadyPaid`, `BadSignature`,
  then the on-chain ENS re-resolution (`NoRecord` or `AddressChanged`).
  `NoRecord` carries the underlying EnsAddrReader error as `reason`.
- Invoices are tracked per payer (`s_paid[payer][invoiceId]`), so one payer
  can't block another payer's invoice with the same ID.
- Order of effects: mark the invoice paid and emit `Settled`, then call
  `safeTransferFrom`. `nonReentrant` (ReentrancyGuardTransient) is on as well.
- The re-resolution goes through an external self-call to
  `currentRecipient`, so the library's reverts can be caught and wrapped.
- Errors use the `PayeeSettlement__` prefix (Cyfrin style).

#### settleWithSwap

- The approver signs a `SwapApproval`, a nested EIP-712 struct:
  `SwapApproval(Approval payment,address tokenIn,uint256 maxAmountIn,uint24 fee)`
  followed by the `Approval` type. A signature for a plain `Approval` can't be
  replayed as a swap, and changing `tokenIn`, `maxAmountIn` or the pool fee
  breaks the signature.
- It runs the same checks as `settle` through a shared `_authorise`, against
  the swap digest, and uses the same `s_paid` ledger. An invoice paid one way
  can't be paid the other way.
- Flow: mark paid, emit `Settled`, pull `maxAmountIn` of `tokenIn` from the
  payer, approve the router for exactly that, call SwapRouter02
  `exactOutputSingle` with `recipient` set to the approved recipient and
  `amountOut` set to the invoice amount, check the recipient's balance went up
  by at least the amount (`ShortDelivery` otherwise), reset the router
  allowance to zero, emit `SwappedIn`, refund the unused input.
- The output goes straight from the pool to the vendor; the contract never
  holds the invoice token. It holds `tokenIn` only inside the call.
- `tokenIn` equal to the invoice token reverts with `SameToken`; that payment
  should use `settle`.
- SwapRouter02's `exactOutputSingle` takes no deadline. The approval's
  `expiry` bounds when the swap can run, and `maxAmountIn` bounds the price.
- The router address is an immutable constructor argument, read from
  `deployments/<chain>.json` (`uniswap.swapRouter02`).
- Tests: unit tests use `MockSwapRouter` (fixed rate, optional short
  delivery); the fork test swaps real WETH for USDC through the Sepolia
  router and checks the vendor gets exactly the amount.

### Compiler

solc 0.8.34. Versions 0.8.28 to 0.8.33 have a high-severity transient-storage
bug, and ReentrancyGuardTransient uses transient storage.

### Tests

- `PayeeSettlement.tree` lists every path through `settle` and
  `settleWithSwap`. The unit and fuzz tests in `PayeeSettlement.t.sol` and
  `PayeeSettlementSwap.t.sol` follow it, using a mock ENS tree
  (`test/mocks/MockEns.sol`).
- `PayeeSettlement.invariant.t.sol` drives random settlements, address
  changes and time jumps, and checks four invariants:
  - the payer's outflow equals the amount settled;
  - no payment ever reaches an address the name didn't resolve to at that
    moment;
  - an invoice is paid at most once per payer;
  - tokens are conserved.
- The fork tests in `EnsAddrReader.t.sol` and `PayeeSettlementFork.t.sol` run
  against Sepolia, using `SEPOLIA_RPC_URL` or the public node (unset the
  variable if it is blank in `.env`). The fork suite includes a real
  WETH-to-USDC swap through the Sepolia SwapRouter02.
- `EnsAddrProbe` and `ProbeEnsAddr.s.sol` are the PER-180 spike. They emit
  `Resolved` so the gas cost of an on-chain read shows in a real transaction.

## Scripts (`scripts/src`)

Resolver write helpers (`setAddrCall`, `setTextCall`, `setDataCall`) and
`revertReason` live in `packages/ens`, shared with the web app.

Every setup script is safe to re-run. Finished steps are skipped, and results
are written to `deployments/<chain>.json` as they land.

- `setup-names`:
  - registers the vendor and payer names (commit-reveal, paid in the
    registrar's mock USDC);
  - creates `billing.<vendor>` in a UserRegistry under the vendor name. A
    subname can't outlive its parent, so it takes the parent's expiry;
  - gives each name its own PermissionedResolver, because resolver roles cover
    every name a resolver serves.
- `check-names` reads every record back through viem and the Universal
  Resolver.
- `grant-roles` funds the billing agent and grants it `setText` for
  `agent-endpoint[mcp]` and `agent-context` on the billing resolver only.
- `check-scoped-rights` sends one allowed write and four forbidden ones from
  the agent key. The forbidden ones must fail the `eth_call` with
  `EACUnauthorizedAccountRoles`. They are then sent with a fixed gas limit, so
  the revert is on chain; `--no-send` stops after the `eth_call`.
- `register-agent`:
  - registers the billing agent in the ERC-8004 registry;
  - stores its registration file on chain as a data URI;
  - sets the ENSIP-25 record and the vendor's ENSIP-31 `payment-preference`.
  The treasurer signs, because the agent can't write `agent-registration`.
- `check-agent` runs `verifyAgent`, `resolveAgent` and `resolveVendor`
  against Sepolia.
- `agent-endpoint[mcp]` points at the local vendor agent
  (`http://localhost:3402/mcp`) until it is hosted (PER-190).
- `rotate-endpoint` signs with the billing agent key and only uses the scoped
  `setText` role from PER-183. `try-redirect` checks the `eth_call` reverts
  with `EACUnauthorizedAccountRoles`, sends it with a fixed gas limit so the
  revert is on chain, then confirms the vendor address didn't change.
- `check-scoped-rights` rewrites the endpoint with its current value, so it
  never undoes a rotation.
- `check-vendor-agent` resolves the endpoint through ENS, then calls both
  MCP tools for every invoice.
- `fund-payer` tops the payer up from the treasurer.

## Vendor agent (`apps/vendor-agent`)

- Stateless Streamable HTTP: each POST to `/mcp` gets a fresh `McpServer` and
  transport, with JSON responses. GET and DELETE return 405. `/health`
  reports the agent name.
- Invoice totals are computed from the line items in USDC base units (6
  decimals). Each response includes:
  - `invoiceKey = keccak256(id)`, the `invoiceId` used in the settlement
    approval;
  - the settlement contract address;
  - the agent's ERC-8004 claim, so the payer can call `verifyAgent`.
- `payTo` in an invoice body is passed through untouched. Nothing in Payee
  Check pays it.
- `invoice_status` reads `Settled` logs filtered by `invoiceId`. It starts at
  `contracts.settlementFromBlock` and reads in 50,000-block chunks to stay
  within public RPC limits.
- Port: `VENDOR_AGENT_PORT`, default 3402.

## Payer agent (`apps/payer-agent`)

- `--pay-with weth` asks `prepare()` for a swap. `uniswapQuoter` calls
  QuoterV2 `quoteExactOutputSingle` through `eth_call` at fee tiers 100, 500,
  3000 and 10000 and keeps the cheapest quote. No pool quoting means
  `SWAP_QUOTE_FAILED`; there are no fallback or mocked quotes.
- The cap is the quote plus the slippage in basis points, rounded up. The
  balance check runs against the input token and that cap, not the invoice
  token, so a payer with no USDC can still pay.
- `Prepared.typedData` is the `SwapApproval` in swap mode; `submit()`
  approves the input token for the cap and calls `settleWithSwap`.

The flow is split so the web app (PER-189) can show the approval between the
two halves.

`prepare()` signs nothing and sends nothing:

1. Refuses a name with fewer than three labels; the vendor is the parent name.
2. `resolveAgent` reads `agent-endpoint[mcp]`, then `verifyAgent` checks the
   ERC-8004 claim the payer already knows (the CLI takes it from
   `deployments/<chain>.json`). No invoice is fetched until this passes.
3. `get_invoice` is called over MCP. The response is untrusted and is
   validated with zod. If it names a different agent than the one verified,
   the payer refuses with `AGENT_MISMATCH`.
4. The invoice's `vendor` must equal the parent name and its token must be on
   the payer's chain.
5. `resolveVendor` gives the recipient. An invoice `payTo` that differs is
   reported as a conflict and ignored. An invoice `settlement` address is also
   ignored; the payer always uses the one in `deployments/<chain>.json`.
6. The token must be in the vendor's `payment-preference` (any token is
   allowed if the record is unset), and `pickPayment` checks the payer's
   balance covers the amount.
7. `invoiceId` is recomputed locally as `keccak256(id)`, and `s_paid` is
   checked.
8. The EIP-712 approval is built with `vendorName = dnsEncode(vendor)`.

`signApproval()` has the approver sign the typed data (local key in CLI
mode, a wallet in the web app). It is separate from `submit()` so an approval
can be signed and submitted later, which the stale-approval demo case needs.

`submit()`:

1. If `s_approverOf(payer)` isn't the approver, the payer calls
   `setApprover`.
2. If the allowance is short, the payer approves the exact amount.
3. `settle` is simulated first, so a contract revert comes back as its named
   error (`PayeeSettlement__AddressChanged` and so on) rather than a failed
   transaction.

Dependencies are injected into `prepare()`, so the refusal paths are unit
tested without a chain. `fund-payer` in `scripts` is re-runnable and only
sends the difference to the 20 USDC / 0.02 ETH target.

## Demo (`scripts/src/demo.ts`)

`pnpm demo` runs the five cases against Sepolia and exits non-zero if any
fails. `--save` writes the output to `docs/demo-run.md`.

- Each run uses a fresh payer derived from `PAYER_PRIVATE_KEY` and the run
  id. `s_paid` is keyed by payer, so INV-001 and INV-003 settle on every run
  without changing the invoices. The treasurer funds the run payer and the
  leftovers are swept back at the end. The vendor payout is the treasurer, so
  the paid USDC comes back too.
- Before the cases, the script puts the vendor `addr` and the
  `agent-registration` record back if an earlier run was interrupted, and
  checks the vendor agent answers.
- Case 2 moves the endpoint between `localhost` and `127.0.0.1` (a query
  string for a hosted URL), fetches through the new value, then moves it back.
  So the ERC-8004 registration file stays in sync.
- Case 3 signs first, then the treasurer changes the vendor `addr`. The
  simulation returns `PayeeSettlement__AddressChanged`; the same call is then
  sent with a fixed gas limit so the revert is on chain, and the payer, old
  recipient and new recipient balances are compared before and after.
- Cases 3 and 5 restore state in a `finally`, whether the case passed or not.

## Web app (`apps/web`)

A thin Next.js layer over `prepare()`, `signApproval()` and `submit()`. No
payment logic lives in the app.

- API routes run on the server: `/api/prepare`, `/api/demo-payer` (balance,
  read only), `/api/demo-pay`, and `/api/vendor` (records, rights, demo
  actions). They read `.env` from the repo root and `deployments/sepolia.json`
  through a static import, because `loadConfig` finds files through
  `import.meta.url`, which isn't reliable once Next bundles the code.
- Wallet mode runs `submit()` in the browser with viem over the wallet's
  provider. The wallet is both payer and approver. If it has never set an
  approver, `submit()` first makes it its own approver.
- Demo payer: the key is `keccak256(PAYER_PRIVATE_KEY, "web:" + session)`,
  with the session id kept in `localStorage`. "New session" gives a fresh
  payer, so already-paid invoices can be paid again.
- The rights table on `/vendor` sends each write as an eth_call from each
  key, using the record's current value, so it reflects what the resolver
  enforces rather than a stored list of roles.
- Next runs with webpack (`--webpack`) and `extensionAlias`, so the workspace
  packages' `.js` imports resolve to their `.ts` sources. Turbopack doesn't
  do that mapping.
- Just-in-time funding: `/api/demo-pay` has the treasurer send the demo payer
  only the USDC shortfall for the invoice being paid (plus gas if it is under
  0.002 ETH), right before it settles. The vendor's payout address is the
  treasurer, so the USDC comes straight back. There is no open top-up route,
  so nobody can drain the treasurer by calling one in a loop. `/api/prepare`
  counts the treasurer's balance as available for a demo payer, so the review
  doesn't refuse with `INSUFFICIENT_BALANCE` before funding.
- The `/vendor` action routes still sign with server keys and have no auth.
  On Sepolia that is an accepted risk: each change has a restore button and
  the demo and the preflight in `pnpm demo` both put records back.
- `check()` clears the previous result before fetching, so a slow review
  never shows the last invoice's details under the new invoice ID.

## Hosting (`apps/vendor-host`, Vercel)

- Vercel runs request handlers, not long-lived servers, so the vendor MCP
  server is wrapped in a Next.js route. `apps/vendor-agent` exports
  `createVendorMcpServer`, `InvoiceBook` and `parseInvoiceRecords` from
  `src/lib.ts`, with the fs loader split into `src/load.ts`, so the host can
  pass invoices from a static JSON import.
- `/mcp` uses the SDK's `WebStandardStreamableHTTPServerTransport` with no
  session id and JSON responses, one server per request. GET and DELETE
  return 405, because stateless mode has no SSE stream or session to close.
- `movedEndpoint` in `packages/ens` gives demo case 2 a second URL for the
  same server: it swaps `localhost` and `127.0.0.1` locally, and toggles a
  `?rotated=1` query on a hosted URL, which the route ignores.
- Public RPC nodes are load balanced, so a read straight after a receipt can
  hit a node that hasn't seen the block. `submit()` polls after each
  transaction until the new approver or allowance reads back, and retries
  the `settle` simulation up to 8 times when the revert isn't a
  `PayeeSettlement__*` error. `ensureFunds` waits the same way for the
  balance. Clients poll every second instead of viem's default four.
- Server routes set `maxDuration` (60 s for reads, 120 s for routes that send
  transactions), since a pay can take four or five transactions.
- `pnpm demo` funds its run payer from the treasurer, or from the payer key
  when web sessions have left the treasurer short, and sweeps the change back
  to whichever key funded it.

## ENS library (`packages/ens`)

- `EnsError` codes:
  - `NO_RESOLVER`: unregistered, expired or never set up;
  - `MISSING_RECORD`: unset or empty;
  - `MALFORMED_RECORD`: set but unparsable.
- `getEnsData` reads ENSIP-24 data records through the Universal Resolver,
  because viem has no helper for them yet.
- `resolveAgent` reports the first missing record in a fixed order:
  `agent-context`, then `agent-endpoint[mcp]`.
- `decodePaymentPreference` follows ENSIP-31:
  - one malformed entry voids the whole record;
  - non-EVM entries are validated but left out of the result.
- `pickPayment` returns `null` when the payer holds none of the listed assets.
  That's a result for the caller, not an error.
- `loadRegistrationFile` reads base64 `data:` URIs and https, and returns a
  reason string for anything else.
- ERC-7930 layout: `Version(2) | ChainType(2) | ChainRefLen(1) | ChainRef |
  AddrLen(1) | Addr`. A Chain Identifier (native asset) has a zero-length
  address.

## Config (`packages/config`)

- Wallet exports often drop the `0x` prefix; private keys are accepted either
  way and normalised.
- Empty strings in `.env` count as unset.
- `required(value, slot)` throws with the slot name instead of defaulting. An
  empty slot means a setup step hasn't run yet.
- `rpcUrlFor` falls back to the public Sepolia node when `SEPOLIA_RPC_URL`
  isn't set. That's fine for reads but slow under load.
