import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Nav } from "./nav";
import { DataToggle } from "../lib/dev-toggle";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], display: "optional", variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], display: "optional", variable: "--font-geist-mono" });

export const metadata = {
  title: "Payee Check",
  description: "Pay an AI billing agent by ENS name. The agent can send invoices but can't redirect the money.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f5" },
    { media: "(prefers-color-scheme: dark)", color: "#121210" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <header className="top">
            <a className="brand" href="/">
              <span className="brand-mark" aria-hidden="true">
                P
              </span>
              <span className="brand-name">Payee Check</span>
            </a>
            <Nav />
          </header>
          {children}
          <footer className="footer row-between">
            <span>Sepolia testnet demo. Not audited.</span>
            <span>ENSv2 · ENSIP-25 · ENSIP-26 · ENSIP-31 · ERC-8004</span>
          </footer>
        </div>
        <DataToggle />
      </body>
    </html>
  );
}
