import type { Metadata } from "next";
import { NexoraHead } from "@/components/nexora-chrome";
import { site } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: `${site.name}: ${site.tagline}`, template: `%s · ${site.name}` },
  description: site.description,
  openGraph: { title: site.name, description: site.description, type: "website" },
  twitter: { card: "summary_large_image", title: site.name, description: site.description },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The NEXORA theme script sets data-nx-theme on <html> before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <head>
        <NexoraHead />
      </head>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
