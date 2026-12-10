"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Check, Plus, ShieldCheck } from "lucide-react";
import {
  BaseError,
  ContractFunctionRevertedError,
  keccak256,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { useApp } from "@/components/AppContext";
import { AgentGlyph, Tusd8Coin } from "@/components/visuals";
import {
  createNetworkClient,
  erc20Abi,
  escrowAbi,
  formatTokenAmount,
  getChainConfig,
  getDeployBlock,
  getLogsChunked,
  shortAddress,
} from "@/lib/aevum";
import { tusd8FloatToRaw } from "@/lib/rates";
import {
  SIM_OWNER,
  agentPay as simAgentPay,
  createMandate as simCreateMandate,
  feeOf,
  listMandates,
  mandateStatus,
  nowSec,
  revokeMandate as simRevokeMandate,
  simId,
  spendableNow,
  spentNow,
  type BlockReason,
  type SimAttempt,
  type SimMandate,
  type SimPayee,
} from "@/lib/sim";

const DEMO_AGENT = { address: "0x86b8ca6945b2f3f888d97eC951A15d6881579973", label: "Bot de pagos a proveedores" };
const SUPPLIERS: SimPayee[] = [
  { address: "0x8192EB50c723c6F828085bef623A94f971AC25b4", label: "Molinos Andinos" },
  { address: "0x909d391a97E8e4dfC23334BD5e9A06e67A617Ff4", label: "Lácteos Illimani" },
  { address: "0x8B24770E07fe09343f68071A3EBDbAFa28Abde94", label: "Transporte Oruro" },
];
const OUTSIDER: SimPayee = { address: "0x9aC55106211fA8A54A6cBdDA9CbcBa579712AeF6", label: "Cuenta desconocida" };
const DURATIONS = [
  { seconds: 24 * 3600, es: "1 día", en: "1 day" },
  { seconds: 7 * 24 * 3600, es: "7 días", en: "7 days" },
  { seconds: 30 * 24 * 3600, es: "30 días", en: "30 days" },
];

const REASONS: Record<BlockReason, { es: string; en: string }> = {
  PayeeNotAllowed: { es: "No está en la lista de proveedores permitidos.", en: "Not on the allowed payee list." },
  ExceedsPerPaymentLimit: { es: "Supera el tope por pago.", en: "Above the per-payment cap." },
  ExceedsDailyLimit: { es: "Supera el tope de las últimas 24 h.", en: "Above the 24-hour limit." },
  InsufficientMandateBalance: { es: "El presupuesto del mandato no alcanza.", en: "Not enough budget left." },
  MandateInactive: { es: "El mandato fue revocado o venció.", en: "The mandate is revoked or expired." },
  NotMandateAgent: { es: "Solo la wallet del agente puede pagar.", en: "Only the agent wallet can pay." },
  ContractPaused: { es: "Pagos pausados por seguridad.", en: "Payments are paused for safety." },
  ZeroAmount: { es: "Ingresa un monto mayor a 0.", en: "Enter an amount above 0." },
};

/** Demo names that are descriptions rather than proper names, shown in the current language. */
const LOCALIZED: Record<string, { es: string; en: string }> = {
  [DEMO_AGENT.address.toLowerCase()]: { es: "Bot de pagos a proveedores", en: "Supplier payout bot" },
  [OUTSIDER.address.toLowerCase()]: { es: "Cuenta desconocida", en: "Unknown account" },
};
const show = (addr: string, fallback: string, lang: "es" | "en") => LOCALIZED[addr.toLowerCase()]?.[lang] ?? fallback;

const labelFor = (addr: string) =>
  [...SUPPLIERS, OUTSIDER, DEMO_AGENT].find((p) => p.address.toLowerCase() === addr.toLowerCase())?.label ??
  shortAddress(addr);

function revertReason(err: unknown): BlockReason | null {
  if (err instanceof BaseError) {
    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      return (reverted.data?.errorName as BlockReason) ?? null;
    }
  }
  return null;
}

function remainingTime(expiresAt: number, lang: "es" | "en") {
  const s = Math.max(0, expiresAt - nowSec());
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return lang === "es" ? `${d} d ${h} h` : `${d}d ${h}h`;
  if (h > 0) return lang === "es" ? `${h} h ${m} min` : `${h}h ${m}m`;
  return `${m} min`;
}

function Meter({ label, value, max, tone }: { label: string; value: bigint; max: bigint; tone: string }) {
  const pct = max > 0n ? Number((value * 1000n) / max) / 10 : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-white/55">{label}</span>
        <span className="tabular text-white">
          {formatTokenAmount(value)} <span className="text-white/45">/ {formatTokenAmount(max)}</span>
        </span>
      </div>
      <div
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className={`h-full rounded-full transition-all duration-500 ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

export default function AgentsPage() {
  const {
    lang,
    network,
    address,
    escrowAddress,
    tokenAddress,
    isContractReady,
    isWrongChain,
    connectWallet,
    switchOrAddChain,
    getWalletClient,
    refreshBalances,
  } = useApp();
  const es = lang === "es";

  const [mandates, setMandates] = useState<SimMandate[]>([]);
  const [liveAttempts, setLiveAttempts] = useState<Record<string, SimAttempt[]>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Create form
  const [agent, setAgent] = useState(DEMO_AGENT.address);
  const [perPayment, setPerPayment] = useState("20");
  const [daily, setDaily] = useState("50");
  const [deposit, setDeposit] = useState("120");
  const [duration, setDuration] = useState(DURATIONS[1].seconds);
  const [payees, setPayees] = useState<string[]>(SUPPLIERS.slice(0, 2).map((s) => s.address));

  const owner = address ?? SIM_OWNER;

  const loadLive = useCallback(async () => {
    if (!isContractReady || !address) return;
    try {
      const client = createNetworkClient(network);
      const logs = await getLogsChunked(client, {
        address: escrowAddress,
        event: escrowAbi.find((i) => i.type === "event" && i.name === "MandateCreated"),
        fromBlock: getDeployBlock(network),
      });
      const mine = logs
        .map((l) => (l as unknown as { args: { mandateId: Hex; owner: Address; agent: Address } }).args)
        .filter(
          (a) => a.owner.toLowerCase() === address.toLowerCase() || a.agent.toLowerCase() === address.toLowerCase()
        );
      const loaded = await Promise.all(
        mine.map(async (a) => {
          const [m, list] = await Promise.all([
            client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "getMandate", args: [a.mandateId] }),
            client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "getMandatePayees", args: [a.mandateId] }),
          ]);
          const view: SimMandate = {
            id: a.mandateId,
            owner: m.owner,
            agent: m.agent,
            agentLabel: labelFor(m.agent),
            maxPerPaymentRaw: m.maxPerPayment.toString(),
            dailyLimitRaw: m.dailyLimit.toString(),
            depositRaw: (m.balance + m.totalSpent).toString(),
            balanceRaw: m.balance.toString(),
            spentInWindowRaw: m.spentInWindow.toString(),
            totalSpentRaw: m.totalSpent.toString(),
            windowStart: Number(m.windowStart),
            createdAt: Number(m.windowStart),
            expiresAt: Number(m.expiresAt),
            revoked: m.revoked,
            payees: list.map((p) => ({ address: p, label: labelFor(p) })),
            attempts: [],
          };
          return view;
        })
      );
      setMandates(loaded.reverse());
    } catch {
      // RPC offline: keep the last view
    }
  }, [isContractReady, address, network, escrowAddress]);

  const reload = useCallback(() => {
    if (isContractReady) void loadLive();
    else setMandates(listMandates());
  }, [isContractReady, loadLive]);

  useEffect(() => {
    reload();
  }, [reload]);

  const ensureWallet = async () => {
    if (!address) {
      await connectWallet();
      return null;
    }
    if (isWrongChain) {
      await switchOrAddChain(network);
      return null;
    }
    return getWalletClient();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const selected = SUPPLIERS.filter((s) => payees.includes(s.address));
    const perRaw = tusd8FloatToRaw(Number(perPayment) || 0);
    const dailyRaw = tusd8FloatToRaw(Number(daily) || 0);
    const depositRaw = tusd8FloatToRaw(Number(deposit) || 0);

    if (!isContractReady) {
      const res = simCreateMandate({
        owner,
        agent,
        agentLabel: labelFor(agent),
        maxPerPaymentRaw: perRaw,
        dailyLimitRaw: dailyRaw,
        depositRaw,
        ttlSeconds: duration,
        payees: selected,
      });
      if (!res.ok) {
        setFormError(
          es
            ? "Revisa los límites: el tope diario debe ser mayor o igual al tope por pago, y elige al menos un proveedor."
            : "Check the limits: the daily limit must be at least the per-payment cap, and pick at least one payee."
        );
        return;
      }
      reload();
      return;
    }

    const wc = await ensureWallet();
    if (!wc || !address) return;
    setBusy(true);
    try {
      const client = createNetworkClient(network);
      const chain = getChainConfig(network);
      const mandateId = keccak256(toHex(`${address}-${Date.now()}`));
      if (depositRaw > 0n) {
        const approveHash = await wc.writeContract({
          account: address,
          chain,
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "approve",
          args: [escrowAddress, depositRaw],
        });
        await client.waitForTransactionReceipt({ hash: approveHash });
      }
      const hash = await wc.writeContract({
        account: address,
        chain,
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "createMandate",
        args: [
          mandateId,
          {
            agent: agent as Address,
            maxPerPayment: perRaw,
            dailyLimit: dailyRaw,
            ttlSeconds: BigInt(duration),
            deposit: depositRaw,
            payees: selected.map((s) => s.address as Address),
          },
        ],
      });
      await client.waitForTransactionReceipt({ hash });
      await refreshBalances();
      await loadLive();
    } catch (err) {
      setFormError(err instanceof Error ? err.message.split("\n")[0] : "Transaction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (m: SimMandate) => {
    if (!isContractReady) {
      simRevokeMandate(m);
      reload();
      return;
    }
    const wc = await ensureWallet();
    if (!wc || !address) return;
    setBusy(true);
    try {
      const client = createNetworkClient(network);
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "revokeMandate",
        args: [m.id as Hex],
      });
      await client.waitForTransactionReceipt({ hash });
      await refreshBalances();
      await loadLive();
    } finally {
      setBusy(false);
    }
  };

  const handleAgentPay = async (m: SimMandate, payee: SimPayee, amount: string, memo: string) => {
    const amountRaw = tusd8FloatToRaw(Number(amount) || 0);
    if (!isContractReady) {
      simAgentPay(m, payee, amountRaw, memo);
      reload();
      return;
    }

    const record = (attempt: SimAttempt) =>
      setLiveAttempts((prev) => ({ ...prev, [m.id]: [attempt, ...(prev[m.id] ?? [])].slice(0, 25) }));
    const base: SimAttempt = {
      id: simId("pay"),
      payee: payee.address,
      payeeLabel: payee.label,
      amountRaw: amountRaw.toString(),
      feeRaw: "0",
      memo,
      at: nowSec(),
      ok: false,
    };

    const wc = await ensureWallet();
    if (!wc || !address) return;
    setBusy(true);
    try {
      const client = createNetworkClient(network);
      const paymentId = keccak256(toHex(`${m.id}-${Date.now()}`));
      const args = [m.id as Hex, paymentId, payee.address as Address, amountRaw, memo] as const;
      // Pre-flight with eth_call: a blocked payment never reaches the chain.
      try {
        await client.simulateContract({ account: address, address: escrowAddress, abi: escrowAbi, functionName: "agentPay", args });
      } catch (err) {
        record({ ...base, reason: revertReason(err) ?? "NotMandateAgent" });
        return;
      }
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "agentPay",
        args,
      });
      await client.waitForTransactionReceipt({ hash });
      record({ ...base, ok: true, feeRaw: feeOf(amountRaw).toString() });
      await loadLive();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-white">{es ? "Agentes" : "Agents"}</h1>
        <p className="mt-2 max-w-[56ch] text-white/65">
          {es
            ? "Deja que un bot pague a tus proveedores, con un presupuesto y límites que tú controlas."
            : "Let a bot pay your suppliers, with a budget and limits you control."}
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleCreate}
          className="space-y-5 rounded-3xl border border-white/10 bg-[#1A1645] p-6 xl:col-span-5 xl:self-start"
        >
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-white p-2">
              <AgentGlyph size={56} />
            </div>
            <h2 className="font-display text-lg font-semibold text-white">{es ? "Nuevo mandato" : "New mandate"}</h2>
          </div>

          <label className="block">
            <span className="text-xs text-white/55">{es ? "Wallet del agente" : "Agent wallet"}</span>
            <input
              value={agent}
              onChange={(e) => setAgent(e.target.value.trim())}
              className="font-hash mt-1 w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2.5 text-[13px] text-white outline-none focus:border-[#F2B705]"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <p className="col-span-3 -mb-1 text-xs text-white/40">{es ? "Montos en tUSD8" : "Amounts in tUSD8"}</p>
            {[
              { k: es ? "Por pago" : "Per payment", v: perPayment, set: setPerPayment },
              { k: es ? "Por día" : "Per day", v: daily, set: setDaily },
              { k: es ? "Presupuesto" : "Budget", v: deposit, set: setDeposit },
            ].map((f) => (
              <label key={f.k} className="block min-w-0">
                <span className="block truncate text-xs text-white/55">{f.k}</span>
                <input
                  inputMode="decimal"
                  value={f.v}
                  onChange={(e) => f.set(e.target.value.replace(",", "."))}
                  aria-label={`${f.k} (tUSD8)`}
                  className="tabular mt-1 w-full min-w-0 rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2.5 text-sm text-white outline-none focus:border-[#F2B705]"
                />
              </label>
            ))}
          </div>

          <fieldset>
            <legend className="text-xs text-white/55">{es ? "Vence en" : "Expires in"}</legend>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {DURATIONS.map((d) => (
                <button
                  key={d.seconds}
                  type="button"
                  onClick={() => setDuration(d.seconds)}
                  aria-pressed={duration === d.seconds}
                  className={`whitespace-nowrap rounded-xl border px-2 py-2 text-sm transition ${
                    duration === d.seconds
                      ? "border-[#F2B705] bg-[#F2B705]/15 text-white"
                      : "border-white/10 text-white/65 hover:border-white/30"
                  }`}
                >
                  {es ? d.es : d.en}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-xs text-white/55">{es ? "Puede pagar solo a" : "Can only pay"}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SUPPLIERS.map((s) => {
                const on = payees.includes(s.address);
                return (
                  <button
                    key={s.address}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPayees((prev) => (on ? prev.filter((p) => p !== s.address) : [...prev, s.address]))}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
                      on ? "border-[#19A974] bg-[#19A974]/15 text-white" : "border-white/12 text-white/55 hover:border-white/30"
                    }`}
                  >
                    {on && <Check className="h-3.5 w-3.5 text-[#7FE0B5]" />}
                    {s.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {formError && (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="cobalt-btn flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            {es ? "Crear mandato" : "Create mandate"}
          </button>
        </form>

        <div className="space-y-6 xl:col-span-7">
          {mandates.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-white/15 p-12 text-center">
              <div className="rounded-2xl bg-white p-3">
                <AgentGlyph size={80} />
              </div>
              <p className="max-w-[36ch] text-white/65">
                {es
                  ? "Crea un mandato y prueba a pagar como el agente: verás cómo los límites frenan cada exceso."
                  : "Create a mandate, then pay as the agent: watch the limits stop every overspend."}
              </p>
            </div>
          ) : (
            mandates.map((m) => (
              <MandateCard
                key={m.id}
                m={{ ...m, attempts: isContractReady ? liveAttempts[m.id] ?? [] : m.attempts }}
                lang={lang}
                busy={busy}
                canRevoke={!isContractReady || m.owner.toLowerCase() === (address ?? "").toLowerCase()}
                onRevoke={() => void handleRevoke(m)}
                onPay={(payee, amount, memo) => void handleAgentPay(m, payee, amount, memo)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function MandateCard({
  m,
  lang,
  busy,
  canRevoke,
  onRevoke,
  onPay,
}: {
  m: SimMandate;
  lang: "es" | "en";
  busy: boolean;
  canRevoke: boolean;
  onRevoke: () => void;
  onPay: (payee: SimPayee, amount: string, memo: string) => void;
}) {
  const es = lang === "es";
  const status = mandateStatus(m);
  const [payeeAddr, setPayeeAddr] = useState(m.payees[0]?.address ?? OUTSIDER.address);
  const [amount, setAmount] = useState("15");
  const [memo, setMemo] = useState(es ? "Pedido semanal" : "Weekly order");
  const options = useMemo(() => {
    const list = [...m.payees];
    for (const s of [...SUPPLIERS, OUTSIDER]) {
      if (!list.some((p) => p.address.toLowerCase() === s.address.toLowerCase())) list.push(s);
    }
    return list;
  }, [m.payees]);
  const last = m.attempts[0];
  const statusChip = {
    active: { es: "Activo", en: "Active", cls: "bg-[#19A974]/15 text-[#7FE0B5]" },
    revoked: { es: "Revocado", en: "Revoked", cls: "bg-[#E0337A]/15 text-[#FF9CC2]" },
    expired: { es: "Vencido", en: "Expired", cls: "bg-white/10 text-white/60" },
  }[status];

  return (
    <article className="overflow-hidden rounded-3xl border border-white/10 bg-[#1A1645]">
      <header className="flex flex-wrap items-center justify-between gap-3 p-6 pb-0">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white p-1.5">
            <AgentGlyph size={40} />
          </div>
          <div>
            <div className="font-display text-base font-semibold text-white">{show(m.agent, m.agentLabel, lang)}</div>
            <div className="font-hash text-xs text-white/45">{shortAddress(m.agent)}</div>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusChip.cls}`}>
            {es ? statusChip.es : statusChip.en}
          </span>
        </div>
        {status !== "revoked" && canRevoke && (
          <button
            type="button"
            onClick={onRevoke}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 px-3.5 py-1.5 text-sm text-rose-200 transition hover:bg-rose-500/15"
          >
            <Ban className="h-3.5 w-3.5" />
            {es ? "Revocar ahora" : "Revoke now"}
          </button>
        )}
      </header>

      <div className="grid gap-5 p-6 2xl:grid-cols-2">
        <Meter label={es ? "Gastado hoy" : "Spent today"} value={spentNow(m)} max={BigInt(m.dailyLimitRaw)} tone="bg-[#F2B705]" />
        <Meter label={es ? "Presupuesto restante" : "Budget left"} value={BigInt(m.balanceRaw)} max={BigInt(m.depositRaw)} tone="bg-[#19A974]" />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/65 2xl:col-span-2">
          <span>
            {es ? "Tope por pago" : "Per payment"}{" "}
            <strong className="tabular text-white">{formatTokenAmount(BigInt(m.maxPerPaymentRaw))}</strong>
          </span>
          <span>
            {es ? "Disponible ahora" : "Spendable now"}{" "}
            <strong className="tabular text-white">{formatTokenAmount(spendableNow(m))}</strong>
          </span>
          {status === "active" && (
            <span>
              {es ? "Vence en" : "Expires in"} <strong className="text-white">{remainingTime(m.expiresAt, lang)}</strong>
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2 2xl:col-span-2">
          {m.payees.map((p) => (
            <span key={p.address} className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-white/75">
              <ShieldCheck className="h-3 w-3 text-[#7FE0B5]" />
              {show(p.address, p.label, lang)}
            </span>
          ))}
        </div>
      </div>

      {/* Act as the agent */}
      <div className="border-t border-white/10 bg-[#110E2E]/60 p-6">
        <div className="text-sm font-semibold text-white">{es ? "Probar el agente" : "Try the agent"}</div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <select
            value={payeeAddr}
            onChange={(e) => setPayeeAddr(e.target.value)}
            aria-label={es ? "Destinatario" : "Payee"}
            className="rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2.5 text-sm text-white"
          >
            {options.map((p) => (
              <option key={p.address} value={p.address}>
                {show(p.address, p.label, lang)}
              </option>
            ))}
          </select>
          <div className="flex items-center rounded-xl border border-white/12 bg-[#110E2E] px-3 focus-within:border-[#F2B705]">
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(",", "."))}
              aria-label={es ? "Monto" : "Amount"}
              className="tabular w-full min-w-0 bg-transparent py-2.5 text-sm text-white outline-none"
            />
            <span className="text-[11px] text-white/40">tUSD8</span>
          </div>
          <input
            value={memo}
            onChange={(e) => setMemo(e.target.value.slice(0, 96))}
            aria-label={es ? "Concepto" : "Memo"}
            className="rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2.5 text-sm text-white outline-none focus:border-[#F2B705]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onPay(options.find((p) => p.address === payeeAddr) ?? OUTSIDER, amount, memo)}
            className="cobalt-btn rounded-xl px-5 py-2.5 text-sm"
          >
            {es ? "Pagar como agente" : "Pay as agent"}
          </button>
        </div>

        {last && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-3 rounded-2xl p-4 ${
              last.ok ? "bg-[#19A974]/12 text-[#BDF3DA]" : "bg-[#E0337A]/12 text-[#FFC4DA]"
            }`}
          >
            {last.ok ? <Tusd8Coin size={36} /> : <Ban className="mt-0.5 h-5 w-5 shrink-0" />}
            <div className="text-sm">
              <div className="font-semibold text-white">
                {last.ok
                  ? es
                    ? `Pagado ${formatTokenAmount(BigInt(last.amountRaw))} tUSD8 a ${show(last.payee, last.payeeLabel, lang)}`
                    : `Paid ${formatTokenAmount(BigInt(last.amountRaw))} tUSD8 to ${show(last.payee, last.payeeLabel, lang)}`
                  : es
                    ? `Bloqueado: ${formatTokenAmount(BigInt(last.amountRaw))} tUSD8 a ${show(last.payee, last.payeeLabel, lang)}`
                    : `Blocked: ${formatTokenAmount(BigInt(last.amountRaw))} tUSD8 to ${show(last.payee, last.payeeLabel, lang)}`}
              </div>
              <div className="mt-0.5">
                {last.ok
                  ? es
                    ? `El proveedor recibe ${formatTokenAmount(BigInt(last.amountRaw) - BigInt(last.feeRaw))}; tarifa ${formatTokenAmount(BigInt(last.feeRaw), undefined, 4)}.`
                    : `Payee receives ${formatTokenAmount(BigInt(last.amountRaw) - BigInt(last.feeRaw))}; fee ${formatTokenAmount(BigInt(last.feeRaw), undefined, 4)}.`
                  : last.reason
                    ? REASONS[last.reason][lang]
                    : ""}
              </div>
            </div>
          </div>
        )}

        {m.attempts.length > 1 && (
          <ol className="mt-4 space-y-1.5" aria-label={es ? "Historial del agente" : "Agent history"}>
            {m.attempts.slice(1, 6).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 text-xs text-white/60">
                <span className="flex items-center gap-2">
                  {a.ok ? <Check className="h-3.5 w-3.5 text-[#7FE0B5]" /> : <Ban className="h-3.5 w-3.5 text-[#FF9CC2]" />}
                  {show(a.payee, a.payeeLabel, lang)}
                  {!a.ok && a.reason && <span className="text-white/40">· {REASONS[a.reason][lang]}</span>}
                </span>
                <span className="tabular">{formatTokenAmount(BigInt(a.amountRaw))}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </article>
  );
}
