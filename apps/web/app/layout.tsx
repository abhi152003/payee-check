import type { ReactNode } from "react";
import { Nav } from "./nav";
import "./globals.css";

export const metadata = {
  title: "Payee Check",
  description: "Pay an agent by ENS name. Its billing agent cannot redirect the money.",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="top">
            <a className="brand" href="/">
              Payee Check
              <small>Pay by ENS name, settle only to what ENS says</small>
            </a>
            <Nav />
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
