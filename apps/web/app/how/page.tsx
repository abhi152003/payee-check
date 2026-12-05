import Link from "next/link";

export const metadata = { title: "How it works · Payee Check" };

const TODAY = [
  {
    title: "Invoices carry their own bank details",
    body: "Whoever controls the invoice controls where the money goes. Swapping the payout details on a real invoice is one of the most common payment frauds.",
  },
  {
    title: "Agent payments trust the agent",
    body: "In HTTP 402 style flows such as x402, the server's response says where to pay. If the agent or its server is compromised, the payer pays the attacker.",
  },
  {
    title: "ENS names are checked once",
    body: "A wallet resolves a name to an address when you type it. If the record changes between your approval and the transaction, nothing notices.",
  },
];

const CHECKS = [
  {
    title: "Verify the agent",
    body: "The billing agent's ENS name and its ERC-8004 identity must point at each other (ENSIP-25). No match, no invoice fetched.",
    tag: "ENSIP-25 · ERC-8004",
  },
  {
    title: "Take the payee from ENS",
    body: "The payout address comes from the vendor's own ENS name, and the token from its payment-preference. Any address in the invoice is shown and ignored.",
    tag: "ENSIP-31",
  },
  {
    title: "Re-check at settlement",
    body: "A human approves the exact recipient. The settlement contract resolves the vendor's name again on chain and refuses if it changed.",
    tag: "PayeeSettlement",
  },
];

const CASES = [
  { n: "1", title: "Normal payment", body: "Pay INV-001. 2.5 USDC goes to the address the vendor's ENS name resolves to.", href: "/" },
  { n: "2", title: "Agent can't redirect", body: "The agent moves its own MCP endpoint, then tries to change the vendor's address. The resolver reverts.", href: "/vendor" },
  { n: "3", title: "Stale approval", body: "Check INV-002, change the vendor address, then approve. Settlement refuses and no funds move.", href: "/vendor" },
  { n: "4", title: "Invoice can't pick the payee", body: "INV-003 names a different payout address. It's flagged and ignored.", href: "/" },
  { n: "5", title: "Unverified agent", body: "Clear the ENSIP-25 record. The payer refuses before fetching any invoice.", href: "/vendor" },
];

export default function HowPage() {
  return (
    <main className="stack-lg">
      <header className="page-head">
        <span className="eyebrow">How it works</span>
        <h1 className="title-xl">Let an AI agent bill you without trusting it with your money.</h1>
        <p className="lede">
          Vendors are giving AI agents the job of sending invoices. Payee Check lets you pay that agent by ENS name,
          while the agent itself has no way to change who gets paid.
        </p>
      </header>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">The problem</h2>
        </div>
        <div className="card">
          <p className="lede" style={{ color: "var(--ink-2)" }}>
            If the thing that sends you the invoice can also tell you where to pay, then anyone who compromises it can
            redirect your payment. With AI agents handling billing, that thing is now software with a key, an endpoint
            and a prompt, all of which can be attacked.
          </p>
        </div>
      </section>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">What exists today</h2>
        </div>
        <div className="grid-3">
          {TODAY.map((t) => (
            <article key={t.title} className="card sunken stack-sm">
              <h3 className="h">{t.title}</h3>
              <p className="small muted">{t.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">What Payee Check does</h2>
        </div>
        <p className="muted" style={{ maxWidth: "64ch" }}>
          The vendor keeps control of its payout address on its own ENS name. Its billing agent gets a subname with
          scoped ENSv2 resolver roles: it can update where to reach it, and nothing else. The payer then runs three
          checks.
        </p>
        <ol className="steps">
          {CHECKS.map((c) => (
            <li key={c.title} className="stack-sm">
              <h3 className="h">{c.title}</h3>
              <p className="small muted">{c.body}</p>
              <span className="badge plain mono" style={{ alignSelf: "flex-start" }}>
                {c.tag}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Who can change what</h2>
        </div>
        <div className="card scroll">
          <table className="small">
            <thead>
              <tr>
                <th>Record</th>
                <th>Vendor (treasurer key)</th>
                <th>Billing agent key</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="mono">payeecheck-vendor.eth addr</td>
                <td>
                  <span className="badge ok">Can write</span>
                </td>
                <td>
                  <span className="badge bad">Denied</span>
                </td>
              </tr>
              <tr>
                <td className="mono">payment-preference</td>
                <td>
                  <span className="badge ok">Can write</span>
                </td>
                <td>
                  <span className="badge bad">Denied</span>
                </td>
              </tr>
              <tr>
                <td className="mono">agent-endpoint[mcp], agent-context</td>
                <td>
                  <span className="badge ok">Can write</span>
                </td>
                <td>
                  <span className="badge ok">Can write</span>
                </td>
              </tr>
              <tr>
                <td className="mono">agent-registration (ENSIP-25)</td>
                <td>
                  <span className="badge ok">Can write</span>
                </td>
                <td>
                  <span className="badge bad">Denied</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="small muted">
          The live version of this table, checked with an eth_call from each key, is on the{" "}
          <Link href="/vendor">Vendor page</Link>.
        </p>
      </section>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Try the five cases</h2>
          <span className="small muted">Every step is a real Sepolia transaction</span>
        </div>
        <div className="card">
          <ul className="guide">
            {CASES.map((c) => (
              <li key={c.n}>
                <span className="n">0{c.n}</span>
                <div className="row-between">
                  <div className="stack-sm" style={{ gap: 2, flex: "1 1 320px" }}>
                    <strong>{c.title}</strong>
                    <span className="small muted">{c.body}</span>
                  </div>
                  <Link className="btn btn-sm" href={c.href}>
                    {c.href === "/" ? "Open Pay" : "Open Vendor"}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
