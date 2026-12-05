"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import type { AppConfig } from "../../lib/types";
import { Addr, Tx, postJson } from "../../lib/ui";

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

const CASES: { title: string; note: string; actions: { action: Action; label: string }[] }[] = [
  {
    title: "Case 2: the agent can't redirect payments",
    note: "The billing agent key holds setText for its own endpoint and context, nothing else.",
    actions: [
      { action: "rotate", label: "Agent: move MCP endpoint" },
      { action: "redirect", label: "Agent: try to set vendor addr" },
    ],
  },
  {
    title: "Case 3: stale approval",
    note: "Check an invoice on the Pay page first, then change the address here, then approve there.",
    actions: [
      { action: "change-addr", label: "Treasurer: change vendor addr" },
      { action: "restore-addr", label: "Restore vendor addr" },
    ],
  },
  {
    title: "Case 5: unverified agent",
    note: "With the ENSIP-25 record cleared, the payer refuses before fetching any invoice.",
    actions: [
      { action: "clear-registration", label: "Treasurer: clear agent-registration" },
      { action: "restore-registration", label: "Restore agent-registration" },
    ],
  },
];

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

  const v = state?.vendor;
  const b = state?.billing;
  const addrMoved = v && v.addr.toLowerCase() !== v.expectedAddr.toLowerCase();

  return (
    <main>
      <h1>Vendor records</h1>
      <p className="lede">
        Live ENS records for the vendor and its billing agent, which key can write what, and the demo actions. Every
        action is a real Sepolia transaction signed on the server.
      </p>

      {error && <section className="card bad">{error}</section>}

      <div className="row" style={{ marginBottom: 16 }}>
        <button onClick={refresh} disabled={loading}>
          {loading ? "Reading Sepolia…" : "Refresh"}
        </button>
      </div>

      {v && b && (
        <div className="grid" style={{ marginBottom: 16 }}>
          <section className={`card ${addrMoved ? "warn" : ""}`}>
            <h2>{v.name}</h2>
            <dl className="kv small">
              <dt>addr</dt>
              <dd>
                <Addr a={v.addr} explorer={ex} />
                {addrMoved && <div className="muted">changed from the treasurer address</div>}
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
            <h2>{b.name}</h2>
            <div className="row" style={{ marginBottom: 8 }}>
              <span className={`badge ${b.verification.ok ? "ok" : "bad"}`}>
                {b.verification.ok ? "ENSIP-25 verified" : "Not verified"}
              </span>
              <span className="small">ERC-8004 #{b.verification.agentId}</span>
            </div>
            {b.verification.reason && <p className="small">{b.verification.reason}</p>}
            <dl className="kv small">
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

      {state && (
        <section className="card">
          <h2>Who can write what</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            Each cell is an eth_call of the write from that key, so it shows what the resolver enforces right now.
          </p>
          <div className="scroll">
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

      <div className="stack">
        {CASES.map((c) => (
          <section key={c.title} className="card">
            <h2>{c.title}</h2>
            <p className="small muted" style={{ marginTop: 0 }}>
              {c.note}
            </p>
            <div className="row">
              {c.actions.map((a) => (
                <button key={a.action} onClick={() => run(a.action)} disabled={busy !== null}>
                  {busy === a.action ? "Sending…" : a.label}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      {log.length > 0 && (
        <section className="card">
          <h2>Activity</h2>
          <ul className="log small">
            {log.map((r) => (
              <li key={r.txHash}>
                <span className={`badge ${r.status === "success" ? "ok" : "bad"}`}>
                  {r.status === "success" ? "Success" : "Reverted"}
                </span>{" "}
                {r.signer}: {r.message} <Tx hash={r.txHash} explorer={ex} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
