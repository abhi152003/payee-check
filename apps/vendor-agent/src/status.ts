import { type Address, type Hex, type PublicClient, parseAbiItem } from "viem";

const settledEvent = parseAbiItem(
  "event Settled(address indexed payer, bytes32 indexed invoiceId, address indexed recipient, bytes vendorName, address token, uint256 amount)",
);

const CHUNK = 49_999n;

export type Payment = {
  payer: Address;
  recipient: Address;
  token: Address;
  amount: string;
  txHash: Hex;
  blockNumber: string;
};

export type InvoiceStatus = { status: "paid" | "unpaid"; payments: Payment[] };

export type StatusReader = (invoiceKey: Hex) => Promise<InvoiceStatus>;

export function settlementStatusReader(client: PublicClient, settlement: Address, fromBlock: bigint): StatusReader {
  return async (invoiceKey) => {
    const latest = await client.getBlockNumber();
    const payments: Payment[] = [];
    for (let start = fromBlock; start <= latest; start += CHUNK + 1n) {
      const end = start + CHUNK > latest ? latest : start + CHUNK;
      const logs = await client.getLogs({
        address: settlement,
        event: settledEvent,
        args: { invoiceId: invoiceKey },
        fromBlock: start,
        toBlock: end,
      });
      for (const log of logs) {
        payments.push({
          payer: log.args.payer!,
          recipient: log.args.recipient!,
          token: log.args.token!,
          amount: log.args.amount!.toString(),
          txHash: log.transactionHash!,
          blockNumber: log.blockNumber!.toString(),
        });
      }
    }
    return { status: payments.length > 0 ? "paid" : "unpaid", payments };
  };
}
