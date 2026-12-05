import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Nav } from "./nav";
import { HeaderActions } from "./header-actions";
import { PayerProvider } from "../lib/payer";
import { TourProvider } from "../lib/tour";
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
        <PayerProvider>
          <TourProvider>
          <div className="shell">
            <header className="top">
              <a className="brand" href="/">
                <span className="brand-mark" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 64 64">
                    <circle cx="12" cy="32" r="6" fill="none" stroke="var(--bg)" strokeOpacity="0.42" strokeWidth="6" />
                    <path d="M18 32 H30" stroke="var(--bg)" strokeOpacity="0.42" strokeWidth="6" strokeLinecap="round" />
                    <circle cx="44" cy="32" r="14" fill="var(--brand-ok)" />
                    <path d="M37.5 32.5 L42 37 L50.5 27.5" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="brand-name">Payee Check</span>
              </a>
              <Nav />
              <HeaderActions />
            </header>
            {children}
            <footer className="footer row-between">
              <span>Sepolia testnet demo. Not audited.</span>
            </footer>
          </div>
          </TourProvider>
        </PayerProvider>
        <DataToggle />
      </body>
    </html>
  );
}
