import { type Address, type PublicClient, parseAbi } from "viem";

export const quoterAbi = parseAbi([
  "function quoteExactOutputSingle((address tokenIn, address tokenOut, uint256 amount, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountIn, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);

export const FEE_TIERS = [100, 500, 3000, 10000] as const;

export type SwapQuote = { quotedIn: bigint; fee: number };

export type SwapQuoter = (tokenIn: Address, tokenOut: Address, amountOut: bigint) => Promise<SwapQuote | null>;

export function uniswapQuoter(client: PublicClient, quoter: Address): SwapQuoter {
  return async (tokenIn, tokenOut, amountOut) => {
    const quotes = await Promise.all(
      FEE_TIERS.map(async (fee): Promise<SwapQuote | null> => {
        try {
          const { result } = await client.simulateContract({
            address: quoter,
            abi: quoterAbi,
            functionName: "quoteExactOutputSingle",
            args: [{ tokenIn, tokenOut, amount: amountOut, fee, sqrtPriceLimitX96: 0n }],
          });
          return { quotedIn: result[0], fee };
        } catch {
          return null;
        }
      }),
    );
    const ok = quotes.filter((q): q is SwapQuote => q !== null && q.quotedIn > 0n);
    if (ok.length === 0) return null;
    return ok.reduce((best, q) => (q.quotedIn < best.quotedIn ? q : best));
  };
}

export const withSlippage = (quotedIn: bigint, bps: number) => (quotedIn * BigInt(10_000 + bps) + 9_999n) / 10_000n;
