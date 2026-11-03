import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ATL / Away — Ridiculously good flight deals",
  description: "Exceptional flights from Atlanta, compared against typical route prices.",
  robots: { index: false, follow: false },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
