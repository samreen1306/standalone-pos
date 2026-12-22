import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ledger & Loom", template: "%s | Ledger & Loom" },
  description: "A point of sale, back office, and online pantry shop.",
  icons: { icon: "/brand.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
