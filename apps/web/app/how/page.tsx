import Link from "next/link";

export const metadata = { title: "How it works · Payee Check" };

const CHECKS = [
  {
    title: "Verify the agent",
    body: "Its ENS name and on-chain ID have to match, or we stop.",
    tag: "ENSIP-25 · ERC-8004",
  },
  {
    title: "Read the payee from ENS",
    body: "We take the address from the vendor's ENS name, not the invoice.",
    tag: "ENSIP-31",
  },
  {
    title: "Check again at settlement",
    body: "The contract looks up the name again and won't pay if it changed.",
    tag: "PayeeSettlement",
  },
];

const CASES = [
  { n: "1", title: "Normal payment", body: "Pay INV-001 to the vendor's ENS address.", href: "/" },
  { n: "2", title: "Agent can't redirect", body: "The agent tries to change the vendor's address. It fails.", href: "/vendor" },
  { n: "3", title: "Stale approval", body: "Change the address after checking INV-002. Nothing gets paid.", href: "/vendor" },
  { n: "4", title: "Invoice can't pick the payee", body: "INV-003 names another address. It's ignored.", href: "/" },
  { n: "5", title: "Unverified agent", body: "Clear the ENSIP-25 record. We stop before fetching the invoice.", href: "/vendor" },
];

export default function HowPage() {
  return (
    <main className="stack-lg">
      <header className="page-head">
        <span className="eyebrow">How it works</span>
        <h1 className="title-xl">An AI agent can send you the bill. It can't change who gets paid.</h1>
      </header>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Three checks</h2>
        </div>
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
      </section>

      <section className="stack">
        <div className="section-head">
          <h2 className="h">Try the five cases</h2>
          <span className="small muted">Real Sepolia transactions</span>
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
