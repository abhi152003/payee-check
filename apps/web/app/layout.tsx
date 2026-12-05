import type { ReactNode } from "react";

export const metadata = {
  title: "Payee Check",
  description: "Pay an agent by ENS name. Its billing agent cannot redirect the money.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
