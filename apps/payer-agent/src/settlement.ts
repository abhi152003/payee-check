import { type Address, type Hex, parseAbi } from "viem";

export const settlementAbi = parseAbi([
  "function settle((bytes32 invoiceId, bytes vendorName, address recipient, address token, uint256 amount, uint64 expiry, address payer) a, bytes signature)",
  "function settleWithSwap(((bytes32 invoiceId, bytes vendorName, address recipient, address token, uint256 amount, uint64 expiry, address payer) payment, address tokenIn, uint256 maxAmountIn, uint24 fee) s, bytes signature)",
  "function setApprover(address approver)",
  "function s_approverOf(address payer) view returns (address)",
  "function s_paid(address payer, bytes32 invoiceId) view returns (bool)",
  "function currentRecipient(bytes vendorName) view returns (address)",
  "error PayeeSettlement__Expired(uint64 expiry)",
  "error PayeeSettlement__AlreadyPaid(bytes32 invoiceId)",
  "error PayeeSettlement__BadSignature()",
  "error PayeeSettlement__NoRecord(bytes vendorName, bytes reason)",
  "error PayeeSettlement__AddressChanged(address approved, address current)",
  "error PayeeSettlement__SameToken(address token)",
  "error PayeeSettlement__ShortDelivery(uint256 expected, uint256 received)",
  "event SwappedIn(address indexed payer, bytes32 indexed invoiceId, address tokenIn, uint256 amountIn)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error SafeERC20FailedOperation(address token)",
]);

export type Approval = {
  invoiceId: Hex;
  vendorName: Hex;
  recipient: Address;
  token: Address;
  amount: bigint;
  expiry: bigint;
  payer: Address;
};

export const approvalTypes = {
  Approval: [
    { name: "invoiceId", type: "bytes32" },
    { name: "vendorName", type: "bytes" },
    { name: "recipient", type: "address" },
    { name: "token", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "expiry", type: "uint64" },
    { name: "payer", type: "address" },
  ],
} as const;

export function approvalTypedData(approval: Approval, chainId: number, settlement: Address) {
  return {
    domain: { name: "PayeeSettlement", version: "1", chainId, verifyingContract: settlement },
    types: approvalTypes,
    primaryType: "Approval" as const,
    message: approval,
  };
}

export type SwapTerms = { tokenIn: Address; maxAmountIn: bigint; fee: number; quotedIn: bigint };

export type SwapApproval = { payment: Approval; tokenIn: Address; maxAmountIn: bigint; fee: number };

export const swapApprovalTypes = {
  SwapApproval: [
    { name: "payment", type: "Approval" },
    { name: "tokenIn", type: "address" },
    { name: "maxAmountIn", type: "uint256" },
    { name: "fee", type: "uint24" },
  ],
  Approval: approvalTypes.Approval,
} as const;

export const toSwapApproval = (approval: Approval, swap: SwapTerms): SwapApproval => ({
  payment: approval,
  tokenIn: swap.tokenIn,
  maxAmountIn: swap.maxAmountIn,
  fee: swap.fee,
});

export function swapApprovalTypedData(approval: Approval, swap: SwapTerms, chainId: number, settlement: Address) {
  return {
    domain: { name: "PayeeSettlement", version: "1", chainId, verifyingContract: settlement },
    types: swapApprovalTypes,
    primaryType: "SwapApproval" as const,
    message: toSwapApproval(approval, swap),
  };
}
