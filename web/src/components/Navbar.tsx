"use client";

import Link from "next/link";
import { useApp } from "./AppContext";
import { QoriMark } from "./visuals";

export function Navbar() {
  const { lang, setLang } = useApp();

  const navItems = [
    { href: "/ramp", label: lang === "es" ? "Convertir" : "Convert" },
    { href: "/checkout", label: lang === "es" ? "Cobrar" : "Get paid" },
    { href: "/agents", label: lang === "es" ? "Agentes" : "Agents" },
    { href: "/docs", label: "Docs" },
  ];

  return (
    <header className="sticky top-4 z-50 mx-auto max-w-6xl px-4 sm:px-6">
      <div className="clean-pill-nav flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <QoriMark size={32} />
          <span className="font-display hidden text-lg font-semibold text-[#16133B] min-[400px]:inline">qoripay</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-full px-4 py-2 text-sm text-[#16133B]/70 transition hover:bg-[#16133B]/5 hover:text-[#16133B]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div role="group" aria-label="Language" className="flex items-center rounded-full bg-[#16133B]/[0.06] p-0.5">
            {(["es", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                aria-pressed={lang === code}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-xs transition ${
                  lang === code ? "bg-white font-semibold text-[#16133B]" : "text-[#16133B]/50 hover:text-[#16133B]"
                }`}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
          <Link href="/dashboard" className="cobalt-btn whitespace-nowrap rounded-full px-4 py-2 text-sm sm:px-5">
            {lang === "es" ? "Abrir app" : "Open app"}
          </Link>
        </div>
      </div>
    </header>
  );
}
