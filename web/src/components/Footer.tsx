"use client";

import Link from "next/link";
import { LINKS, TUSD8_ADDRESS, shortAddress } from "@/lib/aevum";
import { useApp } from "./AppContext";
import { AguayoBand, QoriMark } from "./visuals";

export function Footer() {
  const { lang, escrowAddress, isContractReady } = useApp();

  const links = [
    { href: `${LINKS.explorer}/address/${TUSD8_ADDRESS}`, label: `tUSD8 ${shortAddress(TUSD8_ADDRESS)}`, external: true },
    ...(isContractReady
      ? [{ href: `${LINKS.explorer}/address/${escrowAddress}`, label: `Escrow ${shortAddress(escrowAddress)}`, external: true }]
      : []),
    { href: LINKS.faucetWeb, label: "Faucet", external: true },
    { href: LINKS.explorer, label: "Explorer", external: true },
    { href: "/docs", label: "Docs", external: false },
  ];

  return (
    <footer className="mt-8 bg-[#16133B] text-white">
      <AguayoBand height={14} id="footer-band" />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-10">
        <div className="flex items-center gap-2.5">
          <QoriMark size={28} />
          <span className="font-display text-base font-semibold">qoripay</span>
          <span className="text-sm text-white/50">
            {lang === "es" ? "QDay Aevum · Bolivia" : "QDay Aevum · Bolivia"}
          </span>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/70">
          {links.map((l) =>
            l.external ? (
              <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="hover:text-[#FFD25E]">
                {l.label}
              </a>
            ) : (
              <Link key={l.label} href={l.href} className="hover:text-[#FFD25E]">
                {l.label}
              </Link>
            )
          )}
        </nav>
      </div>
    </footer>
  );
}
