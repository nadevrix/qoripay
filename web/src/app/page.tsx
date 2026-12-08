"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { InstallApp } from "@/components/InstallApp";
import {
  AgentGlyph,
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
    agentTitle: "Tu bot paga. Tú pones los límites.",
    agentBody: "Delega pagos a proveedores con un presupuesto que el contrato hace cumplir.",
    agentRules: ["Tope por pago", "Tope diario", "Solo proveedores permitidos", "Revocas al instante"],
    agentCta: "Crear un agente",
    appTitle: "Llévalo en tu celular",
    appBody: "Instálala desde el navegador, sin tienda de apps. Abre directo en tus cobros.",
    devTitle: "Una llamada y tu tienda cobra",
    devBody: "API REST, SDK para TypeScript y PHP, y webhooks firmados.",
    devCta: "Ver la API",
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
    agentTitle: "Your bot pays. You set the limits.",
    agentBody: "Delegate supplier payouts with a budget the contract enforces.",
    agentRules: ["Per-payment cap", "Daily limit", "Allowed payees only", "Revoke instantly"],
    agentCta: "Create an agent",
    appTitle: "Take it on your phone",
    appBody: "Install it from the browser, no app store needed. Opens straight to your payments.",
    devTitle: "One call and your store gets paid",
    devBody: "REST API, TypeScript and PHP SDKs, and signed webhooks.",
    devCta: "See the API",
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

      {/* Agents: the delegated-payments primitive, shown as the product card */}
      <section className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <h2 className="font-display max-w-[16ch] text-2xl font-semibold text-[#16133B] sm:text-3xl">{c.agentTitle}</h2>
          <p className="mt-4 max-w-[44ch] text-[#16133B]/65">{c.agentBody}</p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {c.agentRules.map((r) => (
              <li key={r} className="rounded-full border border-[#16133B]/12 bg-white px-3.5 py-1.5 text-sm text-[#16133B]">
                {r}
              </li>
            ))}
          </ul>
          <Link href="/agents" className="cobalt-btn mt-8 inline-flex rounded-full px-6 py-3 text-sm">
            {c.agentCta}
          </Link>
        </div>
        <div aria-hidden className="rounded-[32px] bg-[#16133B] p-7 text-white">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white p-1.5">
              <AgentGlyph size={44} />
            </div>
            <div className="font-display text-base font-semibold">{lang === "es" ? "Bot de proveedores" : "Supplier bot"}</div>
            <span className="ml-auto rounded-full bg-[#19A974]/20 px-2.5 py-1 text-xs font-semibold text-[#7FE0B5]">
              {lang === "es" ? "Activo" : "Active"}
            </span>
          </div>
          {[
            { k: lang === "es" ? "Gastado hoy" : "Spent today", v: "30,00 / 50,00", w: "60%", tone: "bg-[#F2B705]" },
            { k: lang === "es" ? "Presupuesto" : "Budget", v: "90,00 / 120,00", w: "75%", tone: "bg-[#19A974]" },
          ].map((m) => (
            <div key={m.k} className="mt-6">
              <div className="flex justify-between text-xs text-white/60">
                <span>{m.k}</span>
                <span className="tabular text-white">{m.v}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-white/10">
                <div className={`h-full rounded-full ${m.tone}`} style={{ width: m.w }} />
              </div>
            </div>
          ))}
          <div className="mt-6 space-y-2 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-[#19A974]/12 px-3.5 py-2.5">
              <span>✓ Molinos Andinos</span>
              <span className="tabular">15,00</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#E0337A]/12 px-3.5 py-2.5 text-[#FFC4DA]">
              <span>⛔ {lang === "es" ? "Supera el tope por pago" : "Above per-payment cap"}</span>
              <span className="tabular">25,00</span>
            </div>
          </div>
        </div>
      </section>

      {/* Install: a real PWA install, not a store badge */}
      <section className="grid items-center gap-10 overflow-hidden rounded-[32px] bg-white px-7 pt-10 sm:px-12 lg:grid-cols-[1fr_auto] lg:pt-0">
        <div className="lg:py-12">
          <h2 className="font-display text-2xl font-semibold text-[#16133B] sm:text-3xl">{c.appTitle}</h2>
          <p className="mt-4 max-w-[40ch] text-[#16133B]/65">{c.appBody}</p>
          <InstallApp lang={lang} className="mt-8" />
        </div>
        <div className="mx-auto h-[300px] overflow-hidden lg:mt-12">
          <PhoneCheckout merchant="Mercado Rodríguez" bs="34,80" tusd8="5,00" />
        </div>
      </section>

      {/* Developers: the call itself is the illustration */}
      <section className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <h2 className="font-display max-w-[16ch] text-2xl font-semibold text-[#16133B] sm:text-3xl">{c.devTitle}</h2>
          <p className="mt-4 max-w-[44ch] text-[#16133B]/65">{c.devBody}</p>
          <Link
            href="/checkout"
            className="mt-8 inline-flex rounded-full border border-[#16133B]/15 bg-white px-6 py-3 text-sm font-medium text-[#16133B] transition hover:border-[#16133B]/40"
          >
            {c.devCta}
          </Link>
        </div>
        <pre className="font-hash overflow-x-auto rounded-[28px] bg-[#16133B] p-7 text-[13px] leading-relaxed text-white/85">
          <code>
            <span className="text-[#FFD25E]">POST</span> /api/v1/orders{"\n"}
            {"{"} &quot;amount&quot;: <span className="text-[#FFD25E]">139.20</span>, &quot;amountType&quot;:{" "}
            <span className="text-[#7FE0B5]">&quot;BOB&quot;</span>, &quot;rail&quot;:{" "}
            <span className="text-[#7FE0B5]">&quot;QR_SIMPLE&quot;</span> {"}"}
            {"\n\n"}
            <span className="text-white/45">{"// 201 Created"}</span>
            {"\n"}
            {"{"}{"\n"}
            {"  "}&quot;orderId&quot;: <span className="text-[#7FE0B5]">&quot;0x7f5c…5bda&quot;</span>,{"\n"}
            {"  "}&quot;tusd8Amount&quot;: <span className="text-[#FFD25E]">&quot;20.000000&quot;</span>,{"\n"}
            {"  "}&quot;checkoutPath&quot;: <span className="text-[#7FE0B5]">&quot;/checkout?orderId=…&quot;</span>,{"\n"}
            {"  "}&quot;event&quot;: <span className="text-[#7FE0B5]">&quot;payment_intent.created&quot;</span>{"\n"}
            {"}"}
          </code>
        </pre>
      </section>
    </div>
  );
}
