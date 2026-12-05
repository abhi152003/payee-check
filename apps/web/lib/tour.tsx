"use client";

import { type ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

type Step = {
  path: string;
  target?: string;
  title: string;
  body: string;
  missing?: string;
};

const STEPS: Step[] = [
  {
    path: "/",
    title: "Quick tour",
    body: "Two minutes. We'll pay an invoice, then try to break it. Payments and the vendor buttons send real Sepolia transactions.",
  },
  {
    path: "/",
    target: "wallet",
    title: "Demo mode or your wallet",
    body: "Demo mode is on, so we give you a funded test wallet. Turn it off to connect your own wallet instead.",
  },
  {
    path: "/",
    target: "payer",
    title: "The wallet that pays",
    body: "Its address and balance. \"New session\" gives you a fresh wallet if an invoice is already paid.",
    missing: "Turn demo mode on, or connect a wallet, to see who pays.",
  },
  {
    path: "/",
    target: "invoice",
    title: "Pick an invoice",
    body: "The billing agent is an ENS name. INV-001 is a normal bill, INV-002 is for the address-change test, INV-003 asks to be paid somewhere else.",
  },
  {
    path: "/",
    target: "pay-with",
    title: "Pay with USDC or WETH",
    body: "With WETH, Uniswap swaps it to USDC in the same transaction. The vendor still gets exact USDC.",
    missing: "Only in demo mode. Turn it on at the top to try paying with WETH.",
  },
  {
    path: "/",
    target: "check",
    title: "Check the invoice",
    body: "Press \"Check invoice\". We verify the agent and read where to pay from ENS. Nothing moves yet.",
  },
  {
    path: "/",
    target: "pays-to",
    title: "Where the money goes",
    body: "The recipient comes from the vendor's ENS name, not from the invoice. The agent can't change it.",
    missing: "Press \"Check invoice\" first. This step waits for the result.",
  },
  {
    path: "/",
    target: "approve",
    title: "Approve and pay",
    body: "We look up the name again right as we pay. If the address changed since you checked, nothing is paid.",
    missing: "Check an invoice first, or press \"New session\" if this one is already paid.",
  },
  {
    path: "/vendor",
    target: "records",
    title: "The vendor's ENS records",
    body: "Live from Sepolia: the address we pay, and the agent's verification record.",
  },
  {
    path: "/vendor",
    target: "rights",
    title: "Who can write what",
    body: "Each key tries each record. The agent can only move its own endpoint, not the address.",
    missing: "Reading Sepolia…",
  },
  {
    path: "/vendor",
    target: "cases",
    title: "Try to break it",
    body: "Each button is an attack, sent as a real transaction. Run one, then go back to Pay and check an invoice.",
  },
  {
    path: "/how",
    target: "how-records",
    title: "What we check, and where",
    body: "Each check names the ENS standard behind it, and the table below shows who can change which record. That's the tour.",
  },
];

const SEEN_KEY = "payee-check-tour-seen";

type TourState = { start: () => void; active: boolean };

const TourContext = createContext<TourState | null>(null);

export function TourProvider({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<number | null>(null);
  const path = usePathname();

  useEffect(() => {
    if (path !== "/") return;
    try {
      if (localStorage.getItem(SEEN_KEY)) return;
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      return;
    }
    setStep(0);
  }, []);

  const start = useCallback(() => setStep(0), []);

  return (
    <TourContext.Provider value={{ start, active: step !== null }}>
      {children}
      {step !== null && <TourOverlay step={step} setStep={setStep} />}
    </TourContext.Provider>
  );
}

export function useTour(): TourState {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used inside TourProvider");
  return ctx;
}

export function TourButton({ label = "Take the tour" }: { label?: string }) {
  const { start, active } = useTour();
  return (
    <button type="button" className="btn btn-sm" onClick={start} disabled={active}>
      {label}
    </button>
  );
}

type Box = { top: number; left: number; width: number; height: number };

const PAD = 6;
const GAP = 12;
const EDGE = 16;

function TourOverlay({ step, setStep }: { step: number; setStep: (n: number | null) => void }) {
  const s = STEPS[step]!;
  const path = usePathname();
  const router = useRouter();
  const [box, setBox] = useState<Box | null>(null);
  const [pop, setPop] = useState<{ top: number; left: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const last = step === STEPS.length - 1;

  const close = useCallback(() => setStep(null), [setStep]);
  const next = useCallback(() => setStep(last ? null : step + 1), [last, step, setStep]);
  const back = useCallback(() => setStep(Math.max(0, step - 1)), [step, setStep]);

  useEffect(() => {
    if (path !== s.path) router.push(s.path);
  }, [path, s.path, router]);

  useEffect(() => {
    popRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, next, back]);

  useEffect(() => {
    setBox(null);
    if (!s.target || path !== s.path) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let el: Element | null = null;
    let scrolled = false;
    let scrolledAt = 0;
    const measure = () => {
      const found = document.querySelector(`[data-tour="${s.target}"]`);
      if (found !== el) {
        el = found;
        scrolled = false;
      }
      if (!el) {
        setBox(null);
        return;
      }
      if (!scrolled) {
        scrolled = true;
        scrolledAt = Date.now();
        el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      }
      const r = el.getBoundingClientRect();
      const off = r.top > window.innerHeight - 40 || r.bottom < 40;
      if (off && scrolledAt && Date.now() - scrolledAt > 900) {
        scrolledAt = 0;
        el.scrollIntoView({ block: "center", behavior: "auto" });
        return;
      }
      setBox((cur) => {
        const nb = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
        if (cur && cur.top === nb.top && cur.left === nb.left && cur.width === nb.width && cur.height === nb.height) return cur;
        return nb;
      });
    };
    measure();
    const id = window.setInterval(measure, 250);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [s.target, s.path, path]);

  useLayoutEffect(() => {
    const p = popRef.current;
    if (!p) return;
    const pw = p.offsetWidth;
    const ph = p.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!box) {
      setPop({ top: Math.max(EDGE, (vh - ph) / 2), left: Math.max(EDGE, (vw - pw) / 2) });
      return;
    }
    const below = box.top + box.height + GAP;
    const above = box.top - GAP - ph;
    let top = below + ph <= vh - EDGE ? below : above >= EDGE ? above : Math.min(vh - ph - EDGE, below);
    top = Math.max(EDGE, top);
    const left = Math.min(Math.max(EDGE, box.left + box.width / 2 - pw / 2), vw - pw - EDGE);
    setPop({ top, left });
  }, [box, step]);

  const showMissing = !!s.target && !box && path === s.path && !!s.missing;

  return (
    <div className="tour" data-dim={!box || undefined}>
      {box && (
        <div
          className="tour-spot"
          aria-hidden="true"
          style={{ transform: `translate(${box.left}px, ${box.top}px)`, width: box.width, height: box.height }}
        />
      )}
      <div
        ref={popRef}
        className="tour-pop"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        style={pop ? { top: pop.top, left: pop.left } : { visibility: "hidden" }}
      >
        <div className="row-between">
          <span className="eyebrow">
            Step {step + 1} of {STEPS.length}
          </span>
          <button type="button" className="tour-x" onClick={close} aria-label="Close tour">
            ×
          </button>
        </div>
        <strong id="tour-title" className="tour-title">
          {s.title}
        </strong>
        <p id="tour-body" className="small" aria-live="polite">
          {showMissing ? s.missing : s.body}
        </p>
        <div className="tour-progress" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} data-on={i <= step || undefined} />
          ))}
        </div>
        <div className="row-between">
          {step > 0 ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={back}>
              Back
            </button>
          ) : (
            <button type="button" className="btn btn-sm btn-ghost" onClick={close}>
              Skip
            </button>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={next}>
            {last ? "Done" : step === 0 ? "Start" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
