import { type Address, formatUnits } from "viem";

export const short = (a: string) => (a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a);

export function Addr({ a, explorer }: { a: Address | string; explorer: string }) {
  return (
    <a className="mono" href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer" title={a}>
      {short(a)}
    </a>
  );
}

export function Tx({ hash, explorer, label }: { hash: string; explorer: string; label?: string }) {
  return (
    <a className="mono" href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer" title={hash}>
      {label ?? short(hash)}
    </a>
  );
}

export const usdcFmt = (v: string | bigint) => `${formatUnits(BigInt(v), 6)} USDC`;
export const ethFmt = (v: string | bigint) => `${Number(formatUnits(BigInt(v), 18)).toFixed(4)} ETH`;

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok && j.error) throw new Error(j.error);
  return j;
}
