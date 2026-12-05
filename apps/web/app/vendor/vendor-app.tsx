"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import type { AppConfig } from "../../lib/types";
import Link from "next/link";
import { vendorFixture } from "../../lib/dev-fixtures";
import { readFixture } from "../../lib/dev-toggle";
import { Addr, Button, Tx, postJson } from "../../lib/ui";

type VendorState = {
  vendor: {
    name: string;
    resolver: Address;
    addr: Address;
    expectedAddr: Address;
    paymentPreference: { chainId: number; token: Address | null; label: string }[] | string | null;
  };
  billing: {
    name: string;
    resolver: Address;
    context: string | null;
    endpoint: string | null;
    registrationKey: string;
    registration: string | null;
    verification: { ok: boolean; reason: string | null; agentId: string; owner: Address | null };
  };
  rights: { label: string; address: Address; can: { record: string; allowed: boolean; reason: string | null }[] }[];
};

type Action = "rotate" | "redirect" | "change-addr" | "restore-addr" | "clear-registration" | "restore-registration";
type ActionResult = { action: Action; txHash: string; status: string; signer: string; message: string };

const CASES: { n: number; title: string; note: string; actions: { action: Action; label: string; restore?: boolean }[] }[] = [
  {
    n: 2,
    title: "The agent can't redirect payments",
    note: "The agent key can move its own MCP endpoint. Its attempt to change the vendor's address reverts.",
    actions: [
      { action: "rotate", label: "Agent: move MCP endpoint" },
      { action: "redirect", label: "Agent: try to set vendor addr" },
    ],
  },
  {
    n: 3,
    title: "A stale approval can't settle",
    note: "Check INV-002 on the Pay page, change the address here, then approve there. Restore when done.",
    actions: [
      { action: "change-addr", label: "Treasurer: change vendor addr" },
      { action: "restore-addr", label: "Restore vendor addr", restore: true },
    ],
  },
  {
    n: 5,
    title: "Unverified agents get nothing",
    note: "Clear the ENSIP-25 record, then check any invoice on the Pay page. Restore when done.",
    actions: [
      { action: "clear-registration", label: "Treasurer: clear agent-registration" },
      { action: "restore-registration", label: "Restore agent-registration", restore: true },
    ],
  },
];

function useElapsed(running: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    setS(0);
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [running]);
  return s;
}

export function VendorApp({ config }: { config: AppConfig }) {
  const ex = config.explorer;
  const [state, setState] = useState<VendorState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<Action | null>(null);
  const [log, setLog] = useState<ActionResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/vendor");
      const j = (await r.json()) as VendorState & { error?: string };
      if (!r.ok) throw new Error(j.error ?? "failed to load");
      setState(j);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const fx = readFixture();
    if (fx) {
      const f = vendorFixture(fx);
      setState(f.state as VendorState);
      setLog(f.log as ActionResult[]);
      return;
    }
    void refresh();
  }, [refresh]);

  async function run(action: Action) {
    setBusy(action);
    setError(null);
    try {
      const r = await postJson<ActionResult>("/api/vendor", { action });
      setLog((l) => [r, ...l]);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const elapsed = useElapsed(busy !== null);
  const v = state?.vendor;
  const b = state?.billing;
  const addrMoved = v && v.addr.toLowerCase() !== v.expectedAddr.toLowerCase();

  return (
    <main className="stack-lg">
      <header className="page-head">
        <span className="eyebrow">Vendor</span>
        <h1 className="title">Vendor records and demo cases</h1>
        <p className="lede">
          Live ENS records for the vendor and its billing agent, which key can write what, and buttons for the demo
          cases. Every button sends a real Sepolia transaction, which takes 15 to 60 seconds.
        </p>
      </header>

      {error && (
        <section className="card bad" role="alert">
          {error}
        </section>
      )}

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Records</h2>
          <Button size="sm" variant="ghost" onClick={refresh} busy={loading} busyLabel="Reading Sepolia…">
            Refresh
          </Button>
        </div>
        {!state && !error && <RecordsSkeleton />}
        {v && b && (
          <div className="grid fade-in">
            <section className={`card ${addrMoved ? "warn" : ""}`}>
              <div className="row-between" style={{ marginBottom: "var(--space-3)" }}>
                <span className="mono small">{v.name}</span>
                {addrMoved ? <span className="badge warn">Address changed</span> : <span className="badge plain">Vendor</span>}
              </div>
              <dl className="kv small">
                <dt>addr</dt>
                <dd>
                  <Addr a={v.addr} explorer={ex} />
                  {addrMoved && <div className="muted xs">changed from the treasurer address</div>}
                </dd>
                <dt>payment-preference</dt>
                <dd>
                  {typeof v.paymentPreference === "string"
                    ? v.paymentPreference
                    : v.paymentPreference === null
                      ? "unset"
                      : v.paymentPreference.map((p) => `${p.label} on ${p.chainId}`).join(", ")}
                </dd>
                <dt>resolver</dt>
                <dd>
                  <Addr a={v.resolver} explorer={ex} />
                </dd>
              </dl>
            </section>

            <section className={`card ${b.verification.ok ? "ok" : "bad"}`}>
              <div className="row-between" style={{ marginBottom: "var(--space-3)" }}>
                <span className="mono small">{b.name}</span>
                <span className={`badge ${b.verification.ok ? "ok" : "bad"}`}>
                  {b.verification.ok ? "ENSIP-25 verified" : "Not verified"}
                </span>
              </div>
              {b.verification.reason && <p className="small" style={{ marginBottom: "var(--space-3)" }}>{b.verification.reason}</p>}
              <dl className="kv small">
                <dt>ERC-8004</dt>
                <dd>#{b.verification.agentId}</dd>
                <dt>agent-endpoint[mcp]</dt>
                <dd className="mono">{b.endpoint ?? "unset"}</dd>
                <dt>agent-context</dt>
                <dd>{b.context ?? "unset"}</dd>
                <dt>agent-registration</dt>
                <dd className="mono">{b.registration ? `"${b.registration}"` : "unset"}</dd>
                <dt>resolver</dt>
                <dd>
                  <Addr a={b.resolver} explorer={ex} />
                </dd>
              </dl>
            </section>
          </div>
        )}
      </section>

      {!state && !error && <RightsSkeleton />}

      {state && (
        <section className="stack fade-in">
          <div className="section-head">
            <h2 className="h">Who can write what</h2>
            <span className="small muted">Live eth_call from each key</span>
          </div>
          <div className="card scroll">
            <table className="small">
              <thead>
                <tr>
                  <th>Record</th>
                  {state.rights.map((k) => (
                    <th key={k.address}>
                      {k.label}
                      <div style={{ fontWeight: 400 }}>
                        <Addr a={k.address} explorer={ex} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state.rights[0]?.can.map((c, i) => (
                  <tr key={c.record}>
                    <td className="mono">{c.record}</td>
                    {state.rights.map((k) => {
                      const cell = k.can[i];
                      return (
                        <td key={k.address}>
                          {cell?.allowed ? (
                            <span className="badge ok">Can write</span>
                          ) : (
                            <span className="badge bad" title={cell?.reason ?? ""}>
                              Denied
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Demo cases</h2>
          <Link className="small" href="/how">
            All five cases
          </Link>
        </div>
        {CASES.map((c) => (
          <section key={c.n} className="card stack-sm">
            <div className="row">
              <span className="badge plain mono">Case {c.n}</span>
              <h3 className="h">{c.title}</h3>
            </div>
            <p className="small muted">{c.note}</p>
            <div className="row" style={{ marginTop: "var(--space-2)" }}>
              {c.actions.map((a) => (
                <Button
                  key={a.action}
                  variant={a.restore ? "ghost" : "secondary"}
                  onClick={() => run(a.action)}
                  disabled={busy !== null && busy !== a.action}
                  busy={busy === a.action}
                  busyLabel={
                    <>
                      Waiting for Sepolia · <span className="secs">{elapsed}s</span>
                    </>
                  }
                >
                  {a.label}
                </Button>
              ))}
            </div>
          </section>
        ))}
      </section>

      {log.length > 0 && (
        <section className="stack">
          <div className="section-head">
            <h2 className="h">Activity</h2>
          </div>
          <div className="card">
            <ol className="timeline small">
              {log.map((r) => (
                <li key={r.txHash} className={`fade-in ${r.status === "success" ? "done" : "fail"}`}>
                  <span>
                    <strong>{r.signer}:</strong> {r.message}
                  </span>
                  <Tx hash={r.txHash} explorer={ex} />
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </main>
  );
}

const VENDOR_ROWS = ["addr", "payment-preference", "resolver"];
const BILLING_ROWS = ["ERC-8004", "agent-endpoint[mcp]", "agent-context", "agent-registration", "resolver"];

function SkeletonCard({ rows }: { rows: string[] }) {
  return (
    <section className="card">
      <div className="row-between" style={{ marginBottom: "var(--space-3)" }}>
        <span className="skeleton small" style={{ ["--w" as string]: "180px" }} />
        <span className="badge plain">Reading…</span>
      </div>
      <dl className="kv small">
        {rows.map((r) => (
          <Fragment key={r}>
            <dt>{r}</dt>
            <dd>
              <span className="skeleton" />
            </dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

function RecordsSkeleton() {
  return (
    <div className="grid" aria-busy="true" aria-label="Reading records from Sepolia">
      <SkeletonCard rows={VENDOR_ROWS} />
      <SkeletonCard rows={BILLING_ROWS} />
    </div>
  );
}

function RightsSkeleton() {
  return (
    <section className="stack" aria-busy="true">
      <div className="section-head">
        <h2 className="h">Who can write what</h2>
        <span className="small muted">Live eth_call from each key</span>
      </div>
      <div className="card scroll">
        <table className="small">
          <thead>
            <tr>
              <th>Record</th>
              <th>
                Treasurer
                <div style={{ fontWeight: 400 }}>
                  <span className="skeleton" style={{ ["--w" as string]: "96px" }} />
                </div>
              </th>
              <th>
                Billing agent
                <div style={{ fontWeight: 400 }}>
                  <span className="skeleton" style={{ ["--w" as string]: "96px" }} />
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((i) => (
              <tr key={i}>
                <td>
                  <span className="skeleton" style={{ ["--w" as string]: "160px" }} />
                </td>
                <td>
                  <span className="skeleton" style={{ ["--w" as string]: "72px" }} />
                </td>
                <td>
                  <span className="skeleton" style={{ ["--w" as string]: "72px" }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
