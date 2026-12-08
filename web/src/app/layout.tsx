import type { Metadata, Viewport } from "next";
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

export const viewport: Viewport = {
  themeColor: "#16133B",
};

export const metadata: Metadata = {
  applicationName: "QoriPay",
  appleWebApp: { capable: true, title: "QoriPay", statusBarStyle: "black-translucent" },
  title: "QoriPay · Cobra en bolivianos, recibe tUSD8",
  description:
    "Escrow reversible, cobros con link y agentes de pago con límites para comercios en Bolivia, sobre QDay Aevum.",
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
