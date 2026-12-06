# Uniswap feedback

Notes from adding an exact-output swap to Payee Check's settlement contract
on Sepolia during ETHGlobal Agentic Markets. The payer holds WETH, the vendor
must receive exactly the invoice amount in USDC, and the swap output has to
go straight to an address read from ENS.

## What we built on

- SwapRouter02 `exactOutputSingle` on Sepolia
  (`0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E`)
- QuoterV2 `quoteExactOutputSingle` (`0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3`)
- `QuoterV2` across all four fee tiers in parallel to find which pools exist for WETH/USDC (we never called the v3 factory directly)
- Working payment:
  [0x268a6b8d…](https://sepolia.etherscan.io/tx/0x268a6b8d11d719cc04c6b12bf9bc18a326ffdeb68f049157e71a54ba9415d5d3)

## What worked well

- Exact output fits invoices. Setting `recipient` to the vendor and
  `amountOut` to the invoice amount meant our contract never held the output
  token, and `amountInMaximum` gave the human approver a hard price cap to
  sign.
- The router reverts if it can't deliver the exact amount within the cap, so
  a moved price fails safely with no funds moved.
- Sepolia had WETH/USDC pools at all four fee tiers, and the quoter answered
  for each. That was enough to do this without any mocks.

## Friction

- Finding the right Sepolia addresses took longer than the integration. The
  router, quoter and factory are spread across docs pages, and some guides
  still show v3 SwapRouter (with a `deadline` field) next to SwapRouter02
  (without one). One table per chain with every contract would help.
- QuoterV2 is not a `view` function, so typed clients treat it as a write.
  We had to call it through `simulateContract`. A note on this in the docs,
  next to the ABI, would save time.
- There is no single call that returns the best fee tier for an exact-output
  quote. We quote all four tiers in parallel and pick the lowest input.
- `exactOutputSingle` on SwapRouter02 has no deadline. We rely on our own
  signed expiry, but it's easy to miss that the deadline moved to
  `multicall(deadline, ...)`.
- Sepolia pool prices are far from mainnet (about 46,800 USDC per WETH when
  we ran this), which is fine for testing but confusing in a demo. A line in
  the docs saying testnet pools are not priced would help.

## Would like

- A per-chain address JSON in a package (`@uniswap/sdk-core` has some of
  this, but not every periphery contract for every testnet).
- A view-friendly quoter, or an official viem example for QuoterV2.
