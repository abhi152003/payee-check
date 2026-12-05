import type { ReactNode } from "react";

export const metadata = { title: "Billing agent", description: "MCP endpoint for the vendor's billing agent." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", margin: 0, padding: 24, maxWidth: 640 }}>{children}</body>
    </html>
  );
}
