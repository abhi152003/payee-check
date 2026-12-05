import type { ReactNode } from "react";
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

const groupInt = (s: string) => {
  const [i, f] = s.split(".");
  const g = BigInt(i ?? "0").toLocaleString("en-GB");
  return f ? `${g}.${f}` : g;
};
export const usdcFmt = (v: string | bigint) => `${groupInt(formatUnits(BigInt(v), 6))} USDC`;
export const ethFmt = (v: string | bigint) => {
  if (BigInt(v) === 0n) return "0 ETH";
  const [i, f = ""] = formatUnits(BigInt(v), 18).split(".");
  return `${groupInt(`${i}.${(f + "0000").slice(0, 4)}`)} ETH`;
};

export const smallFmt = (v: string | bigint, decimals: number, symbol: string) => {
  const [i, f = ""] = formatUnits(BigInt(v), decimals).split(".");
  const frac = f.slice(0, 8).replace(/0+$/, "");
  return `${groupInt(i ?? "0")}${frac ? `.${frac}` : ""} ${symbol}`;
};

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok && j.error) throw new Error(j.error);
  return j;
}

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  busy?: boolean;
  busyLabel?: ReactNode;
  disabled?: boolean;
  tour?: string;
};

export function Button({ children, onClick, type = "button", variant = "secondary", size = "md", busy, busyLabel, disabled, tour }: ButtonProps) {
  const cls = ["btn", variant !== "secondary" && `btn-${variant}`, size !== "md" && `btn-${size}`].filter(Boolean).join(" ");
  return (
    <button type={type} className={cls} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined} data-tour={tour}>
      {busyLabel ? (
        <span className="btn-labels">
          <span aria-hidden={busy || undefined} data-shown={!busy}>
            {children}
          </span>
          <span aria-hidden={!busy || undefined} data-shown={!!busy}>
            <span className="spinner" aria-hidden="true" />
            {busyLabel}
          </span>
        </span>
      ) : (
        <>
          {busy && <span className="spinner" aria-hidden="true" />}
          {children}
        </>
      )}
    </button>
  );
}
