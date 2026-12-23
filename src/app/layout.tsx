import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BizPilot AI — Run your business with clarity",
    template: "%s · BizPilot AI",
  },
  description:
    "BizPilot AI brings sales, inventory, invoicing, and practical AI assistance into one calm workspace for growing businesses.",
  applicationName: "BizPilot AI",
};

export const viewport: Viewport = {
  themeColor: "#0b1f3a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
