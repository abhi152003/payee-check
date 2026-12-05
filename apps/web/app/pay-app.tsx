"use client";

import { useCallback, useEffect, useState } from "react";

const ITEM_LIMIT = 20;
import {
  type Address,
  type EIP1193Provider,
  createPublicClient,
  createWalletClient,
  custom,
} from "viem";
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
import Link from "next/link";
import { payFixture } from "../lib/dev-fixtures";
import { readFixture } from "../lib/dev-toggle";
import { Addr, Button, Tx, ethFmt, postJson, short, usdcFmt } from "../lib/ui";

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
  const [wallet, setWallet] = useState<Address | null>(null);
  const [billingName, setBillingName] = useState(config.billingName);
  const [invoiceId, setInvoiceId] = useState(config.invoices[0] ?? "INV-001");
  const [checking, setChecking] = useState(false);
  const [prep, setPrep] = useState<PrepareResponse | null>(null);
  const [paying, setPaying] = useState(false);
  const [result, setResult] = useState<PayResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const payer = mode === "demo" ? (demo?.address ?? null) : wallet;

  const refreshDemo = useCallback(async (s: string) => {
    const r = await fetch(`/api/demo-payer?session=${s}`);
    if (r.ok) setDemo((await r.json()) as DemoPayer);
  }, []);

  useEffect(() => {
    const fx = readFixture();
    if (fx) {
      const f = payFixture(fx);
      setSession("fixture");
      setDemo(f.demo);
      setBillingName(
        fx === "one"
          ? "billing.a.eth"
          : f.prep.ok
            ? f.prep.prepared.billingName
            : config.billingName,
      );
      setPrep(fx === "empty" ? f.refusal : f.prep);
      setResult(f.result);
      return;
    }
    const s = loadSession();
    setSession(s);
    void refreshDemo(s);
  }, [refreshDemo, config.billingName]);

  const reset = () => {
    setPrep(null);
    setResult(null);
    setError(null);
  };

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
      setError(
        "No browser wallet found. Use the demo payer, or open this page in a browser with a wallet.",
      );
      return;
    }
    const client = createWalletClient({
      chain: sepolia,
      transport: custom(eth),
    });
    const [a] = await client.requestAddresses();
    if (!a) return;
    await client.switchChain({ id: sepolia.id }).catch(() => undefined);
    setWallet(a);
    reset();
  }

  async function check() {
    if (!payer) {
      setError(
        mode === "demo"
          ? "Demo payer is still loading."
          : "Connect a wallet first.",
      );
      return;
    }
    setChecking(true);
    setPrep(null);
    setResult(null);
    setError(null);
    try {
      const who = mode === "demo" ? { session } : { payer };
      setPrep(
        await postJson<PrepareResponse>("/api/prepare", {
          billingName,
          invoiceId,
          ...who,
        }),
      );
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
        setResult(
          await postJson<PayResult>("/api/demo-pay", {
            session,
            approval: p.approval,
          }),
        );
        if (session) void refreshDemo(session);
      } else {
        const eth = window.ethereum;
        if (!eth || !wallet) throw new Error("Connect a wallet first.");
        const approval = fromApprovalJson(p.approval);
        const walletClient = createWalletClient({
          account: wallet,
          chain: sepolia,
          transport: custom(eth),
        });
        const publicClient = createPublicClient({
          chain: sepolia,
          transport: custom(eth),
        });
        const signature = await walletClient.signTypedData({
          account: wallet,
          ...approvalTypedData(approval, p.chainId, p.settlement),
        });
        const r = await submit(
          { approval, settlement: p.settlement },
          { approver: wallet, signature },
          {
            client: publicClient as never,
            payer: walletClient as never,
          },
        );
        setResult(r.ok ? r : { ...r, args: r.args.map(String) });
      }
    } catch (e) {
      setError((e as Error).message.split("\n")[0] ?? "failed");
    } finally {
      setPaying(false);
    }
  }

  return (
    <main className="stack-lg">
      <header className="page-head">
        <span className="eyebrow">Pay</span>
        <h1 className="title">Pay an invoice by ENS name</h1>
        <p className="lede">
          The payer checks the billing agent on chain, fetches its invoice over
          MCP, and pays only the address the vendor's own ENS name resolves to.
          The agent can't change that address.
        </p>
        <div className="row small" style={{ columnGap: "var(--space-4)", rowGap: "var(--space-1)" }}>
          <Link href="/how">How it works</Link>
          <Link href="/vendor">Vendor records and demo cases</Link>
        </div>
      </header>

      <div className="stack">
        <section className="card">
          <div
            className="row-between"
            style={{ marginBottom: "var(--space-4)" }}
          >
            <span className="eyebrow">Payer</span>
            <div className="seg" role="group" aria-label="Payer">
              <button
                aria-pressed={mode === "demo"}
                onClick={() => (setMode("demo"), reset())}
              >
                Demo payer
              </button>
              <button
                aria-pressed={mode === "wallet"}
                onClick={() => (setMode("wallet"), reset())}
              >
                My wallet
              </button>
            </div>
          </div>
          {mode === "demo" ? (
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <dl className="kv small">
                <dt>Address</dt>
                <dd>
                  {demo ? (
                    <Addr a={demo.address} explorer={ex} />
                  ) : (
                    <span className="muted">Loading…</span>
                  )}
                </dd>
                <dt>Balance</dt>
                <dd className="num">
                  {demo ? (
                    <>
                      <span className="nowrap">{usdcFmt(demo.usdc)}</span> ·{" "}
                      <span className="nowrap">{ethFmt(demo.eth)}</span>
                    </>
                  ) : (
                    "…"
                  )}
                </dd>
                <dt>Approver</dt>
                <dd className="muted">
                  A server-held demo key signs the approval
                </dd>
              </dl>
              <Button size="sm" onClick={freshSession}>
                New session
              </Button>
            </div>
          ) : (
            <div className="row-between">
              {wallet ? (
                <span className="small">
                  Connected <Addr a={wallet} explorer={ex} />
                </span>
              ) : (
                <Button onClick={connect}>Connect wallet</Button>
              )}
              <span className="muted small">
                Needs Sepolia USDC and ETH. Your wallet signs and pays.
              </span>
            </div>
          )}
          {mode === "demo" && (
            <p className="xs muted" style={{ marginTop: "var(--space-3)" }}>
              No wallet needed. The treasurer funds this test payer for each
              invoice when you pay, and the vendor's payout is the treasurer, so
              the USDC comes back.
            </p>
          )}
        </section>

        <section className="card">
          <span className="eyebrow">Invoice</span>
          <form
            className="row"
            style={{ alignItems: "flex-end", gap: "var(--space-3)" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!checking) void check();
            }}
          >
            <div className="field">
              <label htmlFor="bn">Billing agent</label>
              <input
                id="bn"
                className="mono"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                enterKeyHint="go"
              />
            </div>
            <div className="field" style={{ flex: "0 1 150px" }}>
              <label htmlFor="inv">Invoice</label>
              <input
                id="inv"
                className="mono"
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                enterKeyHint="go"
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              busy={checking}
              busyLabel="Checking…"
            >
              Check invoice
            </Button>
          </form>
          <div className="chips" style={{ marginTop: "var(--space-3)" }}>
            {config.invoices.map((id) => (
              <button
                key={id}
                className="chip"
                aria-pressed={invoiceId === id}
                onClick={() => setInvoiceId(id)}
              >
                {id}
              </button>
            ))}
          </div>
        </section>

        {error && (
          <section className="card bad enter-sm" role="alert">
            <strong>Something went wrong.</strong> <span>{error}</span>
          </section>
        )}

        {prep && !prep.ok && (
          <section className="card bad stack-sm enter-sm" role="alert">
            <div className="row">
              <span className="badge bad">Refused</span>
              <span className="mono small">{prep.code}</span>
            </div>
            <p>{prep.message}</p>
            {prep.code === "ALREADY_PAID" && mode === "demo" && (
              <div>
                <Button size="sm" onClick={freshSession}>
                  Start a new session to pay it again
                </Button>
              </div>
            )}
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
      </div>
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
  const [allItems, setAllItems] = useState(false);
  const pref = p.paymentPreference?.find(
    (x) => x.token?.toLowerCase() === a.token.toLowerCase(),
  );
  const stale =
    result && !result.ok && result.error === "PayeeSettlement__AddressChanged";
  return (
    <>
      <div className="grid">
        <section className="card ok enter" style={{ ["--i" as string]: 0 }}>
          <div
            className="row-between"
            style={{ marginBottom: "var(--space-3)" }}
          >
            <span className="eyebrow">Agent</span>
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

        <section className="card enter" style={{ ["--i" as string]: 1 }}>
          <span className="eyebrow">Pays to</span>
          <div className="amount">{usdcFmt(a.amount)}</div>
          <dl className="kv small" style={{ marginTop: "var(--space-3)" }}>
            <dt>Recipient</dt>
            <dd>
              <Addr a={a.recipient} explorer={ex} />
              <div className="muted xs">addr of {p.vendorName} on ENS</div>
            </dd>
            <dt>Token</dt>
            <dd>
              {p.invoice.token.symbol} <Addr a={a.token} explorer={ex} />
              <div className="muted xs">
                {pref
                  ? "listed in payment-preference"
                  : "no payment-preference set"}
              </div>
            </dd>
          </dl>
        </section>
      </div>

      {p.conflicts.map((c, ci) => (
        <section key={c.field} className="card warn stack-sm enter" style={{ ["--i" as string]: 2 + ci }}>
          <div className="row">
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

      <section className="card enter" style={{ ["--i" as string]: 2 + p.conflicts.length }}>
        <div className="row-between" style={{ marginBottom: "var(--space-3)" }}>
          <span className="eyebrow">Invoice {p.invoice.id}</span>
          <span className="small muted">Due {p.invoice.dueDate}</span>
        </div>
        <dl className="kv small" style={{ marginBottom: "var(--space-3)" }}>
          <dt>From</dt>
          <dd className="mono">{p.invoice.issuer}</dd>
          {p.invoice.notes && (
            <>
              <dt>Note</dt>
              <dd>{p.invoice.notes}</dd>
            </>
          )}
        </dl>
        {p.invoice.lineItems.length === 0 ? (
          <p className="small muted">No line items on this invoice.</p>
        ) : (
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
                {(allItems
                  ? p.invoice.lineItems
                  : p.invoice.lineItems.slice(0, ITEM_LIMIT)
                ).map((li, i) => (
                  <tr key={i}>
                    <td>{li.description}</td>
                    <td className="num">{li.quantity}</td>
                    <td className="num">{li.unitPrice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {p.invoice.lineItems.length > ITEM_LIMIT && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setAllItems((v) => !v)}
              >
                {allItems
                  ? "Show fewer"
                  : `Show all ${p.invoice.lineItems.length.toLocaleString("en-GB")} items`}
              </Button>
            )}
          </div>
        )}
        <hr className="divider" />
        <details>
          <summary>EIP-712 approval to sign</summary>
          <dl className="kv xs mono" style={{ marginTop: "var(--space-3)" }}>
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
        <section className="card row-between enter" style={{ ["--i" as string]: 3 + p.conflicts.length }}>
          <div className="stack-sm" style={{ gap: 2 }}>
            <strong>
              Approve {usdcFmt(a.amount)} to {short(a.recipient)}
            </strong>
            <span className="small muted">
              Settlement re-checks {p.vendorName} on chain before any USDC
              moves.
            </span>
          </div>
          <Button
            variant="primary"
            size="lg"
            onClick={onPay}
            busy={paying}
            busyLabel="Signing and settling…"
          >
            Approve and pay {usdcFmt(a.amount)}
          </Button>
        </section>
      )}

      {result?.ok && (
        <section className="card ok stack-sm enter-pop" role="status">
          <div className="row">
            <span className="badge ok">Settled</span>
            <strong>
              {usdcFmt(a.amount)} paid to {p.vendorName}
            </strong>
          </div>
          <Steps
            steps={result.steps}
            ex={ex}
            final={{ label: "settle", txHash: result.txHash, ok: true }}
          />
        </section>
      )}

      {stale && result && !result.ok && (
        <section className="card bad stack-sm enter" role="alert">
          <div className="row">
            <span className="badge bad">Not paid</span>
            <strong>
              The vendor's ENS address changed after this approval
            </strong>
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
            The settlement contract checked ENS at payment time and refused. No
            funds moved. Review the new address before approving again.
          </p>
          <Steps steps={result.steps} ex={ex} />
          <div>
            <Button onClick={onReview}>Review again</Button>
          </div>
        </section>
      )}

      {result && !result.ok && !stale && (
        <section className="card bad stack-sm enter" role="alert">
          <div className="row">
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

function Steps({
  steps,
  ex,
  final,
}: {
  steps: { label: string; txHash: string }[];
  ex: string;
  final?: { label: string; txHash: string; ok: boolean };
}) {
  const all = final ? [...steps, final] : steps;
  if (all.length === 0) return null;
  return (
    <ol className="timeline small">
      {all.map((s, i) => (
        <li key={s.txHash} className="done enter-sm" style={{ ["--i" as string]: i }}>
          <span>{s.label}</span>
          <Tx hash={s.txHash} explorer={ex} />
        </li>
      ))}
    </ol>
  );
}
