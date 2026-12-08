"use client";

import { useApp } from "@/components/AppContext";
import { LINKS, TUSD8_ADDRESS } from "@/lib/aevum";
import { AguayoBand } from "@/components/visuals";

function Node({ title, sub, highlight = false }: { title: string; sub: string; highlight?: boolean }) {
  return (
    <div
      className={`rounded-2xl p-4 ${
        highlight ? "bg-[#F2B705] text-[#16133B]" : "border border-white/15 bg-[#110E2E] text-white"
      }`}
    >
      <div className="font-display text-sm font-semibold">{title}</div>
      <div className={`mt-1 text-xs ${highlight ? "text-[#16133B]/70" : "text-white/55"}`}>{sub}</div>
    </div>
  );
}

function Arrow({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 text-white/50 xl:flex-col xl:gap-1" aria-hidden>
      <svg width="40" height="12" viewBox="0 0 40 12" className="rotate-90 xl:rotate-0">
        <path d="M0 6 H34 M28 1 L35 6 L28 11" stroke="currentColor" strokeWidth="1.6" fill="none" />
      </svg>
      <span className="text-[11px]">{label}</span>
    </div>
  );
}

function Outcome({ color, title, value }: { color: string; title: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#110E2E] px-3 py-2">
      <span className="flex items-center gap-2 text-sm text-white">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
        {title}
      </span>
      <span className="tabular text-sm text-white/70">{value}</span>
    </div>
  );
}

export default function DocsPage() {
  const { lang } = useApp();

  return (
    <div className="space-y-8">
      <h1 className="font-display text-3xl font-semibold text-white">
        {lang === "es" ? "Cómo está construido" : "How it is built"}
      </h1>

      {/* Architecture diagram */}
      <section
        aria-label={lang === "es" ? "Diagrama de arquitectura" : "Architecture diagram"}
        className="overflow-hidden rounded-3xl border border-white/10 bg-[#1A1645]"
      >
        <AguayoBand height={12} id="docs-band" />
        {/* Two rows so the diagram fits next to the sidebar: the call path, then the three outcomes. */}
        <div className="space-y-4 p-6 sm:p-8">
          <div className="grid items-center gap-4 xl:grid-cols-[1fr_auto_1fr_auto_1.2fr]">
            <Node title={lang === "es" ? "Comprador" : "Buyer"} sub={lang === "es" ? "Wallet · firma EIP-3009" : "Wallet · EIP-3009 signature"} />
            <Arrow label={lang === "es" ? "firma" : "signs"} />
            <Node title="Relayer" sub="/api/relay · tx legacy" />
            <Arrow label={lang === "es" ? "paga gas" : "pays gas"} />
            <Node title="QoriPayEscrow" sub="Aevum 44005 · Shanghai EVM" highlight />
          </div>
          <div className="flex justify-center xl:justify-end xl:pr-[12%]">
            <svg width="12" height="28" viewBox="0 0 12 28" className="text-white/50" aria-hidden>
              <path d="M6 0 V22 M1 17 L6 23 L11 17" stroke="currentColor" strokeWidth="1.6" fill="none" />
            </svg>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Outcome color="#19A974" title={lang === "es" ? "Comercio" : "Merchant"} value="99,5 %" />
            <Outcome color="#F2B705" title={lang === "es" ? "Tarifa" : "Fee"} value="0,5 %" />
            <Outcome color="#E0337A" title={lang === "es" ? "Devolución" : "Refund"} value="100 %" />
          </div>
        </div>
        <div className="grid gap-4 border-t border-white/10 p-6 sm:p-8 xl:grid-cols-3">
          {[
            { m: "POST", p: "/api/v1/orders", d: lang === "es" ? "Cotiza en Bs y crea el link de pago" : "Quote in Bs and create the payment link" },
            { m: "GET", p: "/api/v1/payments/:id", d: lang === "es" ? "Lee el estado del pago on-chain" : "Read payment status on-chain" },
            { m: "GET", p: "/api/v1/rates", d: lang === "es" ? "Tasa Bs / tUSD8 y tarifa del contrato" : "Bs / tUSD8 rate and contract fee" },
          ].map((e) => (
            <div key={e.p}>
              <div className="font-hash break-all text-[13px] text-white">
                <span className="text-[#FFD25E]">{e.m}</span> {e.p}
              </div>
              <p className="mt-1 text-sm text-white/60">{e.d}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#1A1645] p-6">
          <div className="font-mono-tech text-xs font-semibold text-emerald-400">
            {lang === "es" ? "On-chain en Aevum" : "On-chain on Aevum"}
          </div>
          <ul className="list-disc space-y-2 pl-5 text-sm text-white/75">
            <li>
              {lang === "es"
                ? "Custodia temporal en Smart Contract QoriPayEscrow con expiración obligatoria (5 min – 7 días)."
                : "Time-bounded escrow custody in QoriPayEscrow (5 min – 7 days TTL)."}
            </li>
            <li>
              {lang === "es"
                ? "Split atómico de comisión (0.50% por defecto, tope inmutable de 5.00% en el contrato)."
                : "Atomic fee split (0.50% default, immutable 5.00% hard cap on-chain)."}
            </li>
            <li>
              {lang === "es"
                ? "Pagos sin gas con EIP-3009 (receiveWithAuthorization) usando el dominio oficial tUSD8 v2."
                : "Gasless EIP-3009 authorization using official tUSD8 v2 domain."}
            </li>
            <li>
              {lang === "es"
                ? "Reembolso 100% sin comisión (incluso si el contrato se encuentra pausado por emergencia)."
                : "100% zero-fee refunds always available even under emergency pause."}
            </li>
            <li>
              {lang === "es"
                ? "Directorio on-chain de comercios verificados (Confirmation of Payee)."
                : "On-chain Confirmation of Payee merchant directory."}
            </li>
            <li>
              {lang === "es"
                ? "Mandatos de agente: presupuesto, tope por pago, tope de 24 h, proveedores permitidos, caducidad y revocación instantánea."
                : "Agent mandates: budget, per-payment cap, 24-hour limit, payee allowlist, expiry and instant revocation."}
            </li>
          </ul>
        </div>

        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#1A1645] p-6">
          <div className="font-mono-tech text-xs font-semibold text-[#FFD25E]">
            {lang === "es" ? "Próxima fase: integración bancaria" : "Next phase: bank integration"}
          </div>
          <ul className="list-disc space-y-2 pl-5 text-sm text-white/75">
            <li>
              {lang === "es"
                ? "QR Simple, ACH y billetera móvil se registran hoy por número de comprobante; la confirmación automática llega con un socio PSP boliviano."
                : "QR Simple, ACH and mobile wallet payments are recorded by receipt number today; automatic confirmation arrives with a Bolivian PSP partner."}
            </li>
            <li>
              {lang === "es"
                ? "La tasa Bs / tUSD8 es referencial y se publica en /api/v1/rates; en producción la fija el proveedor de liquidez."
                : "The Bs / tUSD8 rate is a reference rate served at /api/v1/rates; in production the liquidity provider sets it."}
            </li>
            <li>
              {lang === "es"
                ? "Los webhooks firmados se entregan hoy como vista previa en la respuesta de la API; el envío a tu servidor llega con la confirmación on-chain."
                : "Signed webhooks are returned as a preview in the API response today; delivery to your server arrives with on-chain confirmation."}
            </li>
          </ul>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#1A1645] p-6">
        <h2 className="font-display text-xl font-medium text-white">
          {lang === "es" ? "Reglas de QDay Aevum que cumple" : "QDay Aevum constraints it follows"}
        </h2>
        <div className="grid gap-3 text-sm xl:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-[#110E2E] p-4">
            <div className="font-semibold text-white">Shanghai EVM (evm_version = &quot;shanghai&quot;)</div>
            <p className="mt-1 text-white/60">
              Verified with <code>tools/check-shanghai.mjs</code> to ensure zero Cancun opcodes (no
              MCOPY / TSTORE / TLOAD).
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#110E2E] p-4">
            <div className="font-semibold text-white">1,000-Block Log Chunking</div>
            <p className="mt-1 text-white/60">
              <code>getLogsChunked()</code> slices <code>eth_getLogs</code> into 1,000-block ranges
              over HTTPS polling.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#110E2E] p-4">
            <div className="font-semibold text-white">Official tUSD8 (6 decimals)</div>
            <p className="font-hash mt-1 break-all text-xs text-white/60">{TUSD8_ADDRESS}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#110E2E] p-4">
            <div className="font-semibold text-white">Legacy Transactions in Relayer</div>
            <p className="mt-1 text-white/60">
              Server relayer signs type-0 legacy transactions after <code>simulateContract</code>.
            </p>
          </div>
        </div>

        <div className="font-mono-tech pt-2 text-xs text-[#FFD25E]">
          <a href={LINKS.explorer} target="_blank" rel="noreferrer" className="mr-4 underline">
            Aevum Explorer ↗
          </a>
          <a href={LINKS.faucetWeb} target="_blank" rel="noreferrer" className="underline">
            Aevum Faucet ↗
          </a>
        </div>
      </div>
    </div>
  );
}
