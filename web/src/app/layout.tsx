import type { Metadata } from "next";
import { Geist_Mono, Instrument_Sans, Unbounded } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/components/AppContext";
import { AppShell } from "@/components/AppShell";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const unbounded = Unbounded({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "QoriPay — Infraestructura de Pagos tUSD8 ↔ Bs (Bolivia)",
  description:
    "Escrow reversible y pasarela API en tUSD8 ↔ Bs (BOB) sobre QDay Aevum Testnet (Chain 44005).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${instrumentSans.variable} ${unbounded.variable} ${geistMono.variable}`}
    >
      <body className="antialiased">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
