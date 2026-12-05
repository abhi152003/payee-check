import {
  type Address,
  type Hex,
  type PublicClient,
  BaseError,
  ContractFunctionRevertedError,
  decodeErrorResult,
} from "viem";
import { resolverAbi } from "./resolver.js";

export async function revertReason(client: PublicClient, from: Address, to: Address, data: Hex): Promise<string | null> {
  try {
    await client.call({ account: from, to, data });
    return null;
  } catch (e) {
    const raw = (e as BaseError).walk?.((x) => typeof (x as { data?: unknown }).data === "string") as
      | { data?: Hex }
      | undefined;
    if (raw?.data && raw.data.length >= 10) {
      try {
        return decodeErrorResult({ abi: resolverAbi, data: raw.data }).errorName;
      } catch {
        return `unknown revert ${raw.data.slice(0, 10)}`;
      }
    }
    if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError)) return "reverted";
    return `call failed: ${(e as Error).message.split("\n")[0]}`;
  }
}
