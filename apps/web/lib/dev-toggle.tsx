"use client";

import { useEffect, useState } from "react";
import { FIXTURES, type FixtureName } from "./dev-fixtures";

const LABELS: Record<"demo" | FixtureName, string> = {
  demo: "Demo data",
  worst: "Worst case",
  empty: "Empty",
  one: "One",
  huge: "1,000 rows",
};

export const isDev = process.env.NODE_ENV !== "production";

export function readFixture(): FixtureName | null {
  if (!isDev || typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("data");
  return FIXTURES.includes(v as FixtureName) ? (v as FixtureName) : null;
}

export function DataToggle() {
  const [current, setCurrent] = useState<string>("demo");
  useEffect(() => setCurrent(readFixture() ?? "demo"), []);
  if (!isDev) return null;
  const pick = (k: string) => {
    const u = new URL(window.location.href);
    if (k === "demo") u.searchParams.delete("data");
    else u.searchParams.set("data", k);
    window.location.href = u.toString();
  };
  return (
    <div
      style={{
        position: "fixed",
        bottom: 12,
        left: 72,
        right: 12,
        marginInline: "auto",
        width: "fit-content",
        maxWidth: "calc(100vw - 84px)",
        zIndex: 50,
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "#e5e5e5",
        font: "12px system-ui, sans-serif",
        whiteSpace: "nowrap",
        overflowX: "auto",
        scrollbarWidth: "none",
        boxShadow: "0 2px 8px rgb(0 0 0 / 0.15)",
      }}
    >
      {(["demo", ...FIXTURES] as const).map((k) => (
        <button
          key={k}
          onClick={() => pick(k)}
          style={{
            border: 0,
            borderRadius: 999,
            padding: "4px 8px",
            cursor: "pointer",
            background: current === k ? "#fff" : "transparent",
            color: "#222",
            font: "inherit",
          }}
        >
          {LABELS[k]}
        </button>
      ))}
    </div>
  );
}
