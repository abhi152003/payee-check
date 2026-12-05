import {
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
  BaseError,
  ContractFunctionRevertedError,
  erc20Abi,
  isAddressEqual,
} from "viem";
import type { Prepared } from "./prepare.js";
import { type SwapTerms, settlementAbi, toSwapApproval } from "./settlement.js";

const SYNC_TRIES = 8;
const SYNC_DELAY_MS = 2500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SubmitResult =
  | { ok: true; txHash: Hex; steps: { label: string; txHash: Hex }[] }
  | { ok: false; error: string; args: readonly unknown[]; steps: { label: string; txHash: Hex }[] };

export type Signer = { address: Address; signTypedData: (td: Prepared["typedData"]) => Promise<Hex> };

export type SignedApproval = { approver: Address; signature: Hex };

export async function signApproval(prepared: Prepared, approver: Signer): Promise<SignedApproval> {
  return { approver: approver.address, signature: await approver.signTypedData(prepared.typedData) };
}

export async function submit(
  prepared: Pick<Prepared, "approval" | "settlement"> & { swap?: SwapTerms | null },
  signed: SignedApproval,
  opts: { client: PublicClient; payer: WalletClient & { account: { address: Address } } },
): Promise<SubmitResult> {
  const { client, payer } = opts;
  const { approver, signature } = signed;
  const { approval, settlement } = prepared;
  const swap = prepared.swap ?? null;
  const spendToken = swap ? swap.tokenIn : approval.token;
  const spendAmount = swap ? swap.maxAmountIn : approval.amount;
  const steps: { label: string; txHash: Hex }[] = [];
  const send = async (
    label: string,
    req: Parameters<WalletClient["writeContract"]>[0],
    landed: () => Promise<boolean>,
  ) => {
    const hash = await payer.writeContract(req);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${label} reverted: ${hash}`);
    steps.push({ label, txHash: hash });
    for (let i = 0; i < SYNC_TRIES && !(await landed()); i++) await sleep(SYNC_DELAY_MS);
  };
  const approverOf = () =>
    client.readContract({ address: settlement, abi: settlementAbi, functionName: "s_approverOf", args: [approval.payer] });
  const allowanceOf = () =>
    client.readContract({
      address: spendToken,
      abi: erc20Abi,
      functionName: "allowance",
      args: [approval.payer, settlement],
    });

  if (!isAddressEqual(await approverOf(), approver)) {
    await send(
      "set approver",
      { address: settlement, abi: settlementAbi, functionName: "setApprover", args: [approver] } as never,
      async () => isAddressEqual(await approverOf(), approver),
    );
  }

  if ((await allowanceOf()) < spendAmount) {
    await send(
      swap ? "approve swap input" : "approve token",
      { address: spendToken, abi: erc20Abi, functionName: "approve", args: [settlement, spendAmount] } as never,
      async () => (await allowanceOf()) >= spendAmount,
    );
  }

  for (let attempt = 1; ; attempt++) {
    try {
      const { request } = swap
        ? await client.simulateContract({
            account: payer.account,
            address: settlement,
            abi: settlementAbi,
            functionName: "settleWithSwap",
            args: [toSwapApproval(approval, swap), signature],
          })
        : await client.simulateContract({
            account: payer.account,
            address: settlement,
            abi: settlementAbi,
            functionName: "settle",
            args: [approval, signature],
          });
      const hash = await payer.writeContract(request as never);
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") return { ok: false, error: "reverted", args: [hash], steps };
      return { ok: true, txHash: hash, steps };
    } catch (e) {
      const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
      if (revert instanceof ContractFunctionRevertedError && revert.data) {
        const { errorName, args } = revert.data;
        if (errorName.startsWith("PayeeSettlement__") || attempt >= SYNC_TRIES) {
          return { ok: false, error: errorName, args: args ?? [], steps };
        }
      } else if (!(revert instanceof ContractFunctionRevertedError) || attempt >= SYNC_TRIES) {
        throw e;
      }
      await sleep(SYNC_DELAY_MS);
    }
  }
}
