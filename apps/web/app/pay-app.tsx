"use client";

import { useCallback, useEffect, useState } from "react";
import { type Address, type EIP1193Provider, createPublicClient, createWalletClient, custom } from "viem";
import { sepolia } from "viem/chains";
import { approvalTypedData } from "@payee-check/payer-agent/settlement";
import { submit } from "@payee-check/payer-agent/submit";
import {
  type AppConfig,
  type PayResult,
  type PrepareResponse,
  type PreparedView,
  fromApprovalJson,
} from "../lib/types";
import { Addr, Tx, ethFmt, postJson, short, usdcFmt } from "../lib/ui";

type Mode = "demo" | "wallet";
type DemoPayer = { address: Address; usdc: string; eth: string };

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

function newSession() {
  return crypto.randomUUID();
}

function loadSession(): string {
  try {
    const s = localStorage.getItem("payee-check-session");
    if (s) return s;
    const n = newSession();
    localStorage.setItem("payee-check-session", n);
    return n;
  } catch {
    return newSession();
  }
}

export function PayApp({ config }: { config: AppConfig }) {
  const ex = config.explorer;
  const [mode, setMode] = useState<Mode>("demo");
  const [session, setSession] = useState<string | null>(null);
  const [demo, setDemo] = useState<DemoPayer | null>(null);
  const [funding, setFunding] = useState(false);
  const [wallet, setWallet] = useState<Address | null>(null);
  const [billingName, setBillingName] = useState(config.billingName);
  const [invoiceId, setInvoiceId] = useState(config.invoices[0] ?? "INV-001");
  const [checking, setChecking] = useState(false);
  const [prep, setPrep] = useState<PrepareResponse | null>(null);
  const [paying, setPaying] = useState(false);
  const [result, setResult] = useState<PayResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const payer = mode === "demo" ? demo?.address ?? null : wallet;

  const refreshDemo = useCallback(async (s: string) => {
    const r = await fetch(`/api/demo-payer?session=${s}`);
    if (r.ok) setDemo((await r.json()) as DemoPayer);
  }, []);

  useEffect(() => {
    const s = loadSession();
    setSession(s);
    void refreshDemo(s);
  }, [refreshDemo]);

  const reset = () => {
    setPrep(null);
    setResult(null);
    setError(null);
  };

  async function fundDemo() {
    if (!session) return;
    setFunding(true);
    setError(null);
    try {
      const r = await postJson<DemoPayer>("/api/demo-payer", { session });
      setDemo(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFunding(false);
    }
  }

  function freshSession() {
    const n = newSession();
    try {
      localStorage.setItem("payee-check-session", n);
    } catch {}
    setSession(n);
    setDemo(null);
    reset();
    void refreshDemo(n);
  }

  async function connect() {
    setError(null);
    const eth = window.ethereum;
    if (!eth) {
      setError("No browser wallet found. Use the demo payer, or open this page in a browser with a wallet.");
      return;
    }
    const client = createWalletClient({ chain: sepolia, transport: custom(eth) });
    const [a] = await client.requestAddresses();
    if (!a) return;
    await client.switchChain({ id: sepolia.id }).catch(() => undefined);
    setWallet(a);
    reset();
  }

  async function check() {
    if (!payer) {
      setError(mode === "demo" ? "Demo payer is still loading." : "Connect a wallet first.");
      return;
    }
    setChecking(true);
    setResult(null);
    setError(null);
    try {
      setPrep(await postJson<PrepareResponse>("/api/prepare", { billingName, invoiceId, payer }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function approveAndPay(p: PreparedView) {
    setPaying(true);
    setError(null);
    try {
      if (mode === "demo") {
        setResult(await postJson<PayResult>("/api/demo-pay", { session, approval: p.approval }));
        if (session) void refreshDemo(session);
      } else {
        const eth = window.ethereum;
        if (!eth || !wallet) throw new Error("Connect a wallet first.");
        const approval = fromApprovalJson(p.approval);
        const walletClient = createWalletClient({ account: wallet, chain: sepolia, transport: custom(eth) });
        const publicClient = createPublicClient({ chain: sepolia, transport: custom(eth) });
        const signature = await walletClient.signTypedData({
          account: wallet,
          ...approvalTypedData(approval, p.chainId, p.settlement),
        });
        const r = await submit({ approval, settlement: p.settlement }, { approver: wallet, signature }, {
          client: publicClient as never,
          payer: walletClient as never,
        });
        setResult(r.ok ? r : { ...r, args: r.args.map(String) });
      }
    } catch (e) {
      setError((e as Error).message.split("\n")[0] ?? "failed");
    } finally {
      setPaying(false);
    }
  }

  return (
    <main>
      <h1>Pay an invoice by ENS name</h1>
      <p className="lede">
        Enter the vendor's billing agent name. The payer checks the agent on chain, fetches the invoice over MCP,
        and pays only the address the vendor's ENS name resolves to.
      </p>

      <section className="card">
        <h2>Payer</h2>
        <div className="seg" role="group" aria-label="Payer">
          <button aria-pressed={mode === "demo"} onClick={() => (setMode("demo"), reset())}>
            Demo payer
          </button>
          <button aria-pressed={mode === "wallet"} onClick={() => (setMode("wallet"), reset())}>
            My wallet
          </button>
        </div>
        {mode === "demo" ? (
          <div className="stack" style={{ marginBottom: 0 }}>
            <dl className="kv">
              <dt>Address</dt>
              <dd>{demo ? <Addr a={demo.address} explorer={ex} /> : "loading…"}</dd>
              <dt>Balance</dt>
              <dd>{demo ? `${usdcFmt(demo.usdc)}, ${ethFmt(demo.eth)}` : "…"}</dd>
              <dt>Approver</dt>
              <dd className="muted small">server-held demo key signs the EIP-712 approval</dd>
            </dl>
            <div className="row">
              <button onClick={fundDemo} disabled={funding || !session}>
                {funding ? "Funding…" : "Top up from treasurer"}
              </button>
              <button onClick={freshSession}>New session</button>
            </div>
          </div>
        ) : (
          <div className="row">
            {wallet ? (
              <span>
                Connected <Addr a={wallet} explorer={ex} />
              </span>
            ) : (
              <button onClick={connect}>Connect wallet</button>
            )}
            <span className="muted small">Needs Sepolia USDC and ETH. Your wallet signs the approval and pays.</span>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Invoice</h2>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div className="field">
            <label htmlFor="bn">Billing agent</label>
            <input id="bn" value={billingName} onChange={(e) => setBillingName(e.target.value)} spellCheck={false} />
          </div>
          <div className="field" style={{ flex: "0 1 160px" }}>
            <label htmlFor="inv">Invoice</label>
            <input id="inv" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} spellCheck={false} />
          </div>
          <button className="primary" onClick={check} disabled={checking}>
            {checking ? "Checking…" : "Check invoice"}
          </button>
        </div>
        <div className="chips">
          {config.invoices.map((id) => (
            <button key={id} aria-pressed={invoiceId === id} onClick={() => setInvoiceId(id)}>
              {id}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <section className="card bad">
          <strong>Something went wrong.</strong> <span>{error}</span>
        </section>
      )}

      {prep && !prep.ok && (
        <section className="card bad">
          <div className="row">
            <span className="badge bad">Refused</span>
            <span className="mono small">{prep.code}</span>
          </div>
          <p style={{ marginBottom: 0 }}>{prep.message}</p>
        </section>
      )}

      {prep?.ok && (
        <Prepared
          p={prep.prepared}
          ex={ex}
          paying={paying}
          result={result}
          onPay={() => approveAndPay(prep.prepared)}
          onReview={check}
        />
      )}
    </main>
  );
}

function Prepared({
  p,
  ex,
  paying,
  result,
  onPay,
  onReview,
}: {
  p: PreparedView;
  ex: string;
  paying: boolean;
  result: PayResult | null;
  onPay: () => void;
  onReview: () => void;
}) {
  const a = p.approval;
  const pref = p.paymentPreference?.find((x) => x.token?.toLowerCase() === a.token.toLowerCase());
  const stale = result && !result.ok && result.error === "PayeeSettlement__AddressChanged";
  return (
    <>
      <div className="grid" style={{ marginBottom: 16 }}>
        <section className="card ok">
          <h2>Agent</h2>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="badge ok">ENSIP-25 verified</span>
          </div>
          <dl className="kv small">
            <dt>Name</dt>
            <dd className="mono">{p.billingName}</dd>
            <dt>ERC-8004</dt>
            <dd>
              #{p.agent.agentId} on <Addr a={p.agent.registry} explorer={ex} />
            </dd>
            <dt>Endpoint</dt>
            <dd className="mono">{p.agent.mcpEndpoint}</dd>
          </dl>
        </section>

        <section className="card">
          <h2>Pays to</h2>
          <div className="big">{usdcFmt(a.amount)}</div>
          <dl className="kv small" style={{ marginTop: 8 }}>
            <dt>Recipient</dt>
            <dd>
              <Addr a={a.recipient} explorer={ex} />
              <div className="muted">addr of {p.vendorName} on ENS</div>
            </dd>
            <dt>Token</dt>
            <dd>
              {p.invoice.token.symbol} <Addr a={a.token} explorer={ex} />
              <div className="muted">{pref ? "listed in payment-preference" : "no payment-preference set"}</div>
            </dd>
          </dl>
        </section>
      </div>

      {p.conflicts.map((c) => (
        <section key={c.field} className="card warn">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="badge warn">Conflict</span>
            <strong>Invoice {c.field} doesn't match</strong>
          </div>
          <div className="compare">
            <div>
              <div className="label">Invoice says</div>
              <span className="mono small">{c.invoiceSays}</span>
            </div>
            <div>
              <div className="label">Paying</div>
              <span className="mono small">{c.using}</span>
            </div>
          </div>
          <div className="small">{c.note}</div>
        </section>
      ))}

      <section className="card">
        <h2>Invoice {p.invoice.id}</h2>
        <dl className="kv small" style={{ marginBottom: 12 }}>
          <dt>From</dt>
          <dd className="mono">{p.invoice.issuer}</dd>
          <dt>Due</dt>
          <dd>{p.invoice.dueDate}</dd>
          {p.invoice.notes && (
            <>
              <dt>Note</dt>
              <dd>{p.invoice.notes}</dd>
            </>
          )}
        </dl>
        <div className="scroll">
          <table className="small">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Unit</th>
              </tr>
            </thead>
            <tbody>
              {p.invoice.lineItems.map((li, i) => (
                <tr key={i}>
                  <td>{li.description}</td>
                  <td>{li.quantity}</td>
                  <td>{li.unitPrice}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <details>
          <summary>EIP-712 approval to sign</summary>
          <dl className="kv small mono" style={{ marginTop: 12 }}>
            <dt>invoiceId</dt>
            <dd>{a.invoiceId}</dd>
            <dt>vendorName</dt>
            <dd>{a.vendorName}</dd>
            <dt>recipient</dt>
            <dd>{a.recipient}</dd>
            <dt>token</dt>
            <dd>{a.token}</dd>
            <dt>amount</dt>
            <dd>{a.amount}</dd>
            <dt>expiry</dt>
            <dd>
              {a.expiry} ({new Date(Number(a.expiry) * 1000).toLocaleString()})
            </dd>
            <dt>payer</dt>
            <dd>{a.payer}</dd>
            <dt>contract</dt>
            <dd>{p.settlement}</dd>
          </dl>
        </details>
      </section>

      {!result && (
        <div className="row" style={{ marginBottom: 16 }}>
          <button className="primary" onClick={onPay} disabled={paying}>
            {paying ? "Signing and settling…" : `Approve and pay ${usdcFmt(a.amount)}`}
          </button>
          <span className="muted small">to {short(a.recipient)}</span>
        </div>
      )}

      {result?.ok && (
        <section className="card ok">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="badge ok">Settled</span>
            <strong>
              {usdcFmt(a.amount)} paid to {p.vendorName}
            </strong>
          </div>
          <Steps steps={result.steps} ex={ex} />
          <div className="small">
            settle: <Tx hash={result.txHash} explorer={ex} />
          </div>
        </section>
      )}

      {stale && result && !result.ok && (
        <section className="card bad">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="badge bad">Not paid</span>
            <strong>The vendor's ENS address changed after this approval</strong>
          </div>
          <div className="compare">
            <div>
              <div className="label">You approved</div>
              <Addr a={result.args[0] ?? ""} explorer={ex} />
            </div>
            <div>
              <div className="label">{p.vendorName} resolves to now</div>
              <Addr a={result.args[1] ?? ""} explorer={ex} />
            </div>
          </div>
          <p className="small">
            The settlement contract checked ENS at payment time and refused. No funds moved. Review the new address
            before approving again.
          </p>
          <Steps steps={result.steps} ex={ex} />
          <button onClick={onReview}>Review again</button>
        </section>
      )}

      {result && !result.ok && !stale && (
        <section className="card bad">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="badge bad">Not paid</span>
            <span className="mono small">{result.error}</span>
          </div>
          <div className="small mono">{result.args.join(", ")}</div>
          <Steps steps={result.steps} ex={ex} />
        </section>
      )}
    </>
  );
}

function Steps({ steps, ex }: { steps: { label: string; txHash: string }[]; ex: string }) {
  if (steps.length === 0) return null;
  return (
    <ul className="log small">
      {steps.map((s) => (
        <li key={s.txHash}>
          {s.label}: <Tx hash={s.txHash} explorer={ex} />
        </li>
      ))}
    </ul>
  );
}
