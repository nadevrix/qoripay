"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Bot,
  CreditCard,
  Home,
  Layers,
  Wallet,
} from "lucide-react";
import { formatTokenAmount, shortAddress, type NetworkKey } from "@/lib/aevum";
import { useApp } from "./AppContext";
import { AguayoBand, QoriMark } from "./visuals";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";

const NETWORK_LABELS: Record<NetworkKey, string> = {
  aevum: "Aevum 44005",
  fork: "Fork 440050",
  local: "Anvil 31337",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === "/";

  const {
    lang,
    setLang,
    enabledNetworks,
    network,
    setNetwork,
    address,
    isWrongChain,
    isConnecting,
    tusd8Balance,
    connectWallet,
    disconnectWallet,
    switchOrAddChain,
  } = useApp();

  // Match the document background to the current surface so overscroll and long pages never flash the
  // light landing color behind the dark app.
  useEffect(() => {
    const color = isLanding ? "#F3F5F4" : "#110E2E";
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }, [isLanding]);

  if (isLanding) {
    return (
      <div className="min-h-screen overflow-x-clip bg-[#F3F5F4] text-[#16133B]">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
        <Footer />
      </div>
    );
  }

  const sideLinks = [
    { href: "/dashboard", label: lang === "es" ? "Inicio" : "Overview", icon: Home },
    { href: "/ramp", label: lang === "es" ? "Convertir" : "Convert", icon: ArrowLeftRight },
    { href: "/orders", label: lang === "es" ? "Órdenes" : "Orders", icon: Layers },
    { href: "/checkout", label: lang === "es" ? "Cobrar" : "Get paid", icon: CreditCard },
    { href: "/agents", label: lang === "es" ? "Agentes" : "Agents", icon: Bot },
  ];

  const bottomLinks = [
    { href: "/docs", label: "Docs", icon: BookOpen },
    { href: "/", label: lang === "es" ? "Portada" : "Home page", icon: ArrowLeft },
  ];

  return (
    <div className="min-h-screen bg-[#110E2E] text-white md:flex md:bg-[linear-gradient(to_right,#0C0A24_16rem,#110E2E_16rem)]">
      {/* Desktop Web3 Sidebar */}
      <aside className="relative hidden w-64 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0C0A24] p-5 pt-7 md:sticky md:top-0 md:flex md:h-screen">
        <div className="absolute inset-x-0 top-0">
          <AguayoBand height={8} id="side-band" />
        </div>
        <div className="space-y-6">
          <Link href="/" className="flex items-center gap-2.5 px-1">
            <QoriMark size={28} />
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              qoripay
            </span>
          </Link>

          {/* Account / Network Switcher Box (Web3 dApp style) */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F2B705]/20 text-[#FFD25E]">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-white">
                    {address ? shortAddress(address) : lang === "es" ? "Sin wallet" : "Disconnected"}
                  </div>
                  <div className="font-mono-tech flex items-center gap-1 text-[10px] text-white/50">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        address && !isWrongChain ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                    />
                    {address ? `${formatTokenAmount(tusd8Balance)} tUSD8` : "Chain 44005"}
                  </div>
                </div>
              </div>
            </div>

            {enabledNetworks.length > 1 && (
              <select
                aria-label="Select network"
                value={network}
                onChange={(e) => setNetwork(e.target.value as NetworkKey)}
                className="font-mono-tech mt-2.5 w-full cursor-pointer rounded-lg border border-white/10 bg-[#110E2E] px-2.5 py-1.5 text-[11px] text-white/85 outline-none"
              >
                {enabledNetworks.map((net) => (
                  <option key={net} value={net}>
                    {NETWORK_LABELS[net]}
                  </option>
                ))}
              </select>
            )}
          </div>

          <nav className="space-y-1">
            {sideLinks.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                    active
                      ? "border border-white/15 bg-white/[0.08] text-white"
                      : "text-white/60 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-[#FFD25E]" : "text-white/45"}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-4 border-t border-white/10 pt-4">
          <div className="space-y-1">
            {bottomLinks.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs transition ${
                    active
                      ? "bg-white/[0.08] text-white"
                      : "text-white/55 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 text-white/45" />
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5">
              {(["en", "es"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`font-mono-tech cursor-pointer rounded-full px-2 py-0.5 text-[10px] ${
                    lang === code ? "bg-[#F2B705] text-[#16133B] font-semibold" : "text-white/50 hover:text-white"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            {isWrongChain ? (
              <button
                type="button"
                onClick={() => void switchOrAddChain(network)}
                className="font-mono-tech flex cursor-pointer items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[10px] text-amber-300"
              >
                <AlertTriangle className="h-3 w-3" />
                Switch
              </button>
            ) : address ? (
              <button
                type="button"
                onClick={disconnectWallet}
                className="font-mono-tech cursor-pointer text-[10px] text-white/45 hover:text-white"
              >
                {lang === "es" ? "Desconectar" : "Disconnect"}
              </button>
            ) : (
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => void connectWallet()}
                className="cobalt-btn font-mono-tech flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[10px] font-medium"
              >
                <Wallet className="h-3 w-3" />
                {lang === "es" ? "Conectar" : "Connect"}
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Topbar for dApp */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0C0A24] px-4 py-3 md:hidden">
        <Link href="/" className="flex items-center gap-2">
          <QoriMark size={28} />
          <span className="font-display text-base font-semibold">qoripay</span>
        </Link>
        <div className="flex items-center gap-2">
          {!address ? (
            <button
              type="button"
              onClick={() => void connectWallet()}
              className="cobalt-btn font-mono-tech rounded-full px-3 py-1.5 text-[11px]"
            >
              {lang === "es" ? "Conectar" : "Connect"}
            </button>
          ) : (
            <span className="font-mono-tech rounded-full border border-white/15 px-3 py-1 text-[11px]">
              {shortAddress(address)}
            </span>
          )}
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 bg-[#0C0A24] px-4 py-2 md:hidden">
        {sideLinks.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`font-mono-tech shrink-0 rounded-full px-3 py-1 text-[11px] ${
              pathname === item.href ? "bg-[#F2B705] text-[#16133B] font-semibold" : "bg-white/5 text-white/65"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>

      {/* Main Workspace Canvas */}
      <main className="flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
