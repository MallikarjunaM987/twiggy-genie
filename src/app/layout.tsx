import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — Order Food Over AI & MCP",
  description:
    "Safety-first AI food ordering assistant with an authenticated Streamable HTTP MCP server, deterministic guardrails, and live order tracking.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen overflow-x-hidden antialiased">{children}</body>
    </html>
  );
}
