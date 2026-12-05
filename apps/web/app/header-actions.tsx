"use client";

import { usePayer } from "../lib/payer";
import { short } from "../lib/ui";

export function HeaderActions() {
  const { demo, setDemo, wallet, connecting, walletError, connect, disconnect } = usePayer();
  return (
    <div className="top-actions" data-tour="wallet">
      <button
        type="button"
        role="switch"
        aria-checked={demo}
        className="switch"
        onClick={() => setDemo(!demo)}
      >
        <span className="switch-track" aria-hidden="true">
          <span className="switch-knob" />
        </span>
        <span className="switch-label">
          Demo<span className="switch-label-long"> mode</span>
        </span>
      </button>
      {wallet && !demo ? (
        <button type="button" className="btn btn-sm wallet-chip" onClick={disconnect} title="Disconnect">
          <span className="wallet-dot" aria-hidden="true" />
          <span className="mono">{short(wallet)}</span>
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={connect}
          disabled={demo || connecting}
          title={demo ? "Turn off demo mode to connect your own wallet" : undefined}
        >
          {connecting ? "Connecting…" : "Connect wallet"}
        </button>
      )}
      {walletError && !demo && (
        <p className="top-note" role="alert">
          {walletError}
        </p>
      )}
    </div>
  );
}
