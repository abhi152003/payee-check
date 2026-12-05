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
import { settlementAbi } from "./settlement.js";

export type SubmitResult =
  | { ok: true; txHash: Hex; steps: { label: string; txHash: Hex }[] }
  | { ok: false; error: string; args: readonly unknown[]; steps: { label: string; txHash: Hex }[] };

export type Signer = { address: Address; signTypedData: (td: Prepared["typedData"]) => Promise<Hex> };

export type SignedApproval = { approver: Address; signature: Hex };

export async function signApproval(prepared: Prepared, approver: Signer): Promise<SignedApproval> {
  return { approver: approver.address, signature: await approver.signTypedData(prepared.typedData) };
}

export async function submit(
  prepared: Pick<Prepared, "approval" | "settlement">,
  signed: SignedApproval,
  opts: { client: PublicClient; payer: WalletClient & { account: { address: Address } } },
): Promise<SubmitResult> {
  const { client, payer } = opts;
  const { approver, signature } = signed;
  const { approval, settlement } = prepared;
  const steps: { label: string; txHash: Hex }[] = [];
  const send = async (label: string, req: Parameters<WalletClient["writeContract"]>[0]) => {
    const hash = await payer.writeContract(req);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${label} reverted: ${hash}`);
    steps.push({ label, txHash: hash });
  };

  const current = await client.readContract({
    address: settlement,
    abi: settlementAbi,
    functionName: "s_approverOf",
    args: [approval.payer],
  });
  if (!isAddressEqual(current, approver)) {
    await send("set approver", {
      address: settlement,
      abi: settlementAbi,
      functionName: "setApprover",
      args: [approver],
    } as never);
  }

  const allowance = await client.readContract({
    address: approval.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [approval.payer, settlement],
  });
  if (allowance < approval.amount) {
    await send("approve token", {
      address: approval.token,
      abi: erc20Abi,
      functionName: "approve",
      args: [settlement, approval.amount],
    } as never);
  }

  try {
    const { request } = await client.simulateContract({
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
      return { ok: false, error: revert.data.errorName, args: revert.data.args ?? [], steps };
    }
    throw e;
  }
}
