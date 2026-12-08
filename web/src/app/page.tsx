"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { useApp } from "@/components/AppContext";
import {
  AguayoBand,
  BsNote,
  PhoneCheckout,
  QrGlyph,
  SplitGlyph,
  Tusd8Coin,
  VaultGlyph,
} from "@/components/visuals";
import { DEFAULT_BOB_RATE, DEFAULT_FEE_BPS } from "@/lib/rates";

const COPY = {
  es: {
    title: "Cobra en bolivianos. Recibe tUSD8.",
    sub: "Escrow reversible y checkout para comercios en Bolivia, sobre QDay Aevum.",
    open: "Abrir la app",
    checkout: "Probar el checkout",
    flowTitle: "Así se mueve un pago",
    steps: [
      { title: "Bloquea tUSD8", body: "Queda en el contrato, no en nuestras manos." },
      { title: "Paga en Bs con QR", body: "QR Simple, ACH o billetera móvil." },
      { title: "Liquida o devuelve", body: "Al comercio con 0,50 %, o de vuelta al 100 %." },
    ],
    convTitle: "Ida y vuelta, con la tarifa a la vista",
    youSend: "Envías",
    youGet: "Recibe el comercio",
    fee: "Tarifa",
    rate: "Tasa referencial",
    refund: "Devolución",
    refundValue: "0 % de tarifa",
    devTitle: "Una llamada y tu tienda cobra",
    devBody: "API REST, SDK para TypeScript y PHP, y webhooks firmados.",
    devCta: "Ver la API",
    simulated: "Rieles bancarios simulados en testnet",
  },
  en: {
    title: "Charge in bolivianos. Settle in tUSD8.",
    sub: "Reversible escrow and checkout for Bolivian merchants, on QDay Aevum.",
    open: "Open the app",
    checkout: "Try the checkout",
    flowTitle: "How a payment moves",
    steps: [
      { title: "Lock tUSD8", body: "Held by the contract, never by us." },
      { title: "Pay in Bs by QR", body: "QR Simple, ACH or mobile wallet." },
      { title: "Settle or refund", body: "To the merchant at 0.50%, or back at 100%." },
    ],
    convTitle: "Both directions, fee in plain sight",
    youSend: "You send",
    youGet: "Merchant receives",
    fee: "Fee",
    rate: "Reference rate",
    refund: "Refund",
    refundValue: "0% fee",
    devTitle: "One call and your store gets paid",
    devBody: "REST API, TypeScript and PHP SDKs, and signed webhooks.",
    devCta: "See the API",
    simulated: "Bank rails simulated on testnet",
  },
} as const;

const fmt = (n: number, lang: "es" | "en") =>
  n.toLocaleString(lang === "es" ? "es-BO" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function LandingPage() {
  const { lang } = useApp();
  const c = COPY[lang];

  const [bsToTusd, setBsToTusd] = useState(true);
  const [amount, setAmount] = useState("139.20");

  const quote = useMemo(() => {
    const value = Number(amount) || 0;
    const gross = bsToTusd ? value / DEFAULT_BOB_RATE : value;
    const fee = (gross * DEFAULT_FEE_BPS) / 10_000;
    const net = gross - fee;
    return {
      fee,
      out: bsToTusd ? net : net * DEFAULT_BOB_RATE,
    };
  }, [amount, bsToTusd]);

  const stepArt = [<VaultGlyph key="v" />, <QrGlyph key="q" size={96} seed={11} />, <SplitGlyph key="s" />];

  return (
    <div className="space-y-24 sm:space-y-32">
      {/* Hero: the product itself, a QR charge in Bs that settles in tUSD8 */}
      <section className="grid items-center gap-12 pt-8 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
        <div>
          <h1 className="font-display max-w-[13ch] text-[2.2rem] font-semibold leading-[1.05] text-[#16133B] sm:text-6xl">
            {c.title}
          </h1>
          <p className="mt-6 max-w-[42ch] text-lg leading-relaxed text-[#16133B]/70">{c.sub}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/dashboard" className="cobalt-btn rounded-full px-7 py-3.5 text-sm">
              {c.open}
            </Link>
            <Link
              href="/checkout"
              className="rounded-full border border-[#16133B]/15 bg-white px-7 py-3.5 text-sm font-medium text-[#16133B] transition hover:border-[#16133B]/40"
            >
              {c.checkout}
            </Link>
          </div>
        </div>

        <div className="relative mx-auto h-[540px] w-full max-w-[500px] overflow-hidden sm:overflow-visible" aria-hidden>
          <div className="absolute inset-x-0 top-[38%] -rotate-6 overflow-hidden rounded-xl shadow-lg">
            <AguayoBand height={110} id="hero-band" />
          </div>
          <BsNote className="absolute left-0 top-10 -rotate-[10deg] drop-shadow-xl" width={220} />
          <PhoneCheckout className="absolute left-1/2 top-4 -translate-x-1/2" animate />
          <div className="anim-coin-drop absolute bottom-10 right-2 drop-shadow-2xl sm:right-6">
            <Tusd8Coin size={128} />
          </div>
        </div>
      </section>

      {/* Flow: a real sequence, so the steps are numbered */}
      <section>
        <h2 className="font-display text-2xl font-semibold text-[#16133B] sm:text-3xl">{c.flowTitle}</h2>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {c.steps.map((step, i) => (
            <li key={step.title} className="relative rounded-3xl bg-white p-7">
              <div className="flex h-28 items-center">{stepArt[i]}</div>
              <div className="mt-6 flex items-baseline gap-3">
                <span className="font-display text-sm font-semibold text-[#E0337A]">{i + 1}</span>
                <h3 className="font-display text-lg font-semibold text-[#16133B]">{step.title}</h3>
              </div>
              <p className="mt-2 pl-6 text-[15px] text-[#16133B]/65">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Live converter: interaction instead of explanation */}
      <section className="overflow-hidden rounded-[32px] bg-[#16133B] text-white">
        <AguayoBand height={22} id="conv-band" />
        <div className="grid gap-10 p-7 sm:p-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 className="font-display max-w-[16ch] text-2xl font-semibold sm:text-3xl">{c.convTitle}</h2>
            <dl className="mt-8 grid grid-cols-3 gap-4">
              {[
                { k: c.rate, v: `${fmt(DEFAULT_BOB_RATE, lang)} Bs` },
                { k: c.fee, v: `${fmt(DEFAULT_FEE_BPS / 100, lang)} %` },
                { k: c.refund, v: c.refundValue },
              ].map((item) => (
                <div key={item.k}>
                  <dt className="text-xs text-white/55">{item.k}</dt>
                  <dd className="font-display mt-1 text-lg font-semibold text-[#FFD25E]">{item.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-3xl bg-white p-3 text-[#16133B]">
            <label className="block rounded-2xl bg-[#F3F5F4] px-5 py-4">
              <span className="text-xs text-[#16133B]/60">{c.youSend}</span>
              <div className="mt-1 flex items-center justify-between gap-3">
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(",", "."))}
                  className="font-display tabular w-full bg-transparent text-3xl font-semibold outline-none"
                  aria-label={c.youSend}
                />
                <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-sm font-semibold">
                  {bsToTusd ? "Bs" : "tUSD8"}
                </span>
              </div>
            </label>

            <div className="relative h-3">
              <button
                type="button"
                onClick={() => setBsToTusd((v) => !v)}
                aria-label={lang === "es" ? "Invertir dirección" : "Swap direction"}
                className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 rotate-90 items-center justify-center rounded-full border-4 border-white bg-[#F2B705] text-[#16133B] transition hover:bg-[#FFD25E]"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#F3F5F4] px-5 py-4">
              <span className="text-xs text-[#16133B]/60">{c.youGet}</span>
              <div className="mt-1 flex items-center justify-between gap-3">
                <output className="font-display tabular text-3xl font-semibold">{fmt(quote.out, lang)}</output>
                <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-sm font-semibold">
                  {bsToTusd ? "tUSD8" : "Bs"}
                </span>
              </div>
              <div className="tabular mt-2 text-xs text-[#16133B]/55">
                {c.fee}: {fmt(quote.fee, lang)} tUSD8
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Developers: show the call and its result side by side */}
      <section className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <h2 className="font-display max-w-[16ch] text-2xl font-semibold text-[#16133B] sm:text-3xl">{c.devTitle}</h2>
          <p className="mt-4 max-w-[44ch] text-[#16133B]/65">{c.devBody}</p>
          <pre className="font-hash mt-8 overflow-x-auto rounded-2xl bg-[#16133B] p-5 text-[12.5px] leading-relaxed text-white/85">
            <code>
              <span className="text-[#FFD25E]">POST</span> /api/v1/orders{"\n"}
              {"{"}{"\n"}
              {"  "}&quot;amount&quot;: <span className="text-[#FFD25E]">139.20</span>,{"\n"}
              {"  "}&quot;amountType&quot;: <span className="text-[#7FE0B5]">&quot;BOB&quot;</span>,{"\n"}
              {"  "}&quot;rail&quot;: <span className="text-[#7FE0B5]">&quot;QR_SIMPLE&quot;</span>{"\n"}
              {"}"}
            </code>
          </pre>
          <Link
            href="/checkout"
            className="mt-6 inline-flex rounded-full border border-[#16133B]/15 bg-white px-6 py-3 text-sm font-medium text-[#16133B] transition hover:border-[#16133B]/40"
          >
            {c.devCta}
          </Link>
        </div>
        <div className="hidden justify-center rounded-[32px] bg-white py-12 lg:flex">
          <PhoneCheckout merchant="Tienda Sucre" bs="69,60" tusd8="10,00" />
        </div>
      </section>

      <p className="-mt-12 text-center text-xs text-[#16133B]/45 sm:-mt-20">{c.simulated}</p>
    </div>
  );
}
