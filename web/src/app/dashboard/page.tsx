"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Check, ExternalLink, RefreshCw, Shield } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Tusd8Coin } from "@/components/visuals";
import {
  bytes3ToCurrency,
  createNetworkClient,
  escrowAbi,
  formatTokenAmount,
  getChainConfig,
  getDeployBlock,
  getLogsChunked,
  shortAddress,
  txExplorerUrl,
} from "@/lib/aevum";
import { BOLIVIA_RAILS, DEFAULT_BOB_RATE, type BoliviaRailId } from "@/lib/rates";

interface ActivityItem {
  kind: string;
  orderId: string;
  amount: bigint;
  currency?: string;
  txHash: string;
}

export default function DashboardPage() {
  const {
    lang,
    network,
    escrowAddress,
    isContractReady,
    address,
    isWrongChain,
    connectWallet,
    switchOrAddChain,
    getWalletClient,
  } = useApp();

  const [metrics, setMetrics] = useState({
    volume: 0n,
    fees: 0n,
    orders: 0n,
    refunds: 0n,
    instant: 0n,
    feeBps: 50,
    paused: false,
  });
  const [events, setEvents] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isRegisteredMerchant, setIsRegisteredMerchant] = useState(false);

  const [bizName, setBizName] = useState("Comercio Bolivia Demo");
  const [bizRails, setBizRails] = useState("BOB QR Simple, ACH Bancario Bolivia");
  const [regBusy, setRegBusy] = useState(false);
  const [regMsg, setRegMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isContractReady) return;
    setLoading(true);
    try {
      const client = createNetworkClient(network);
      const [volume, fees, orders, refunds, instant, feeBps, paused] = await Promise.all([
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "totalVolume" }),
        client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "totalFeesCollected",
        }),
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "totalOrders" }),
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "totalRefunds" }),
        client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "totalInstantPayments",
        }),
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "feeBps" }),
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "paused" }),
      ]);
      setMetrics({
        volume,
        fees,
        orders,
        refunds,
        instant,
        feeBps: Number(feeBps),
        paused: Boolean(paused),
      });

      if (address) {
        const prof = await client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "getMerchant",
          args: [address],
        });
        setIsRegisteredMerchant(Boolean(prof.registered));
      }

      const fromBlock = getDeployBlock(network);
      const [instantLogs, settledLogs] = await Promise.all([
        getLogsChunked(client, {
          address: escrowAddress,
          event: escrowAbi.find((i) => i.type === "event" && i.name === "InstantPaid"),
          fromBlock,
        }),
        getLogsChunked(client, {
          address: escrowAddress,
          event: escrowAbi.find((i) => i.type === "event" && i.name === "OrderSettled"),
          fromBlock,
        }),
      ]);

      const merged: ActivityItem[] = [];
      for (const l of instantLogs) {
        const a = (l as unknown as { args: Record<string, unknown> }).args;
        merged.push({
          kind: "InstantPaid",
          orderId: String(a.orderId),
          amount: BigInt((a.grossAmount as bigint) ?? 0n),
          currency: bytes3ToCurrency(a.fiatCurrency as `0x${string}`),
          txHash: l.transactionHash ?? "",
        });
      }
      for (const l of settledLogs) {
        const a = (l as unknown as { args: Record<string, unknown> }).args;
        merged.push({
          kind: "OrderSettled",
          orderId: String(a.orderId),
          amount: BigInt((a.netAmount as bigint) ?? 0n) + BigInt((a.feeAmount as bigint) ?? 0n),
          txHash: l.transactionHash ?? "",
        });
      }
      setEvents(merged.reverse().slice(0, 20));
    } catch {
      // ignore offline RPC
    } finally {
      setLoading(false);
    }
  }, [isContractReady, network, escrowAddress, address]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleRegisterMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegMsg(null);
    if (!isContractReady) {
      setRegMsg(
        lang === "es"
          ? "Despliega el contrato primero para registrar tu comercio on-chain."
          : "Deploy the escrow contract first to register on-chain."
      );
      return;
    }
    if (!address) {
      await connectWallet();
      return;
    }
    if (isWrongChain) {
      await switchOrAddChain(network);
      return;
    }
    const wc = getWalletClient();
    if (!wc) return;
    setRegBusy(true);
    try {
      const publicClient = createNetworkClient(network);
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "registerMerchant",
        args: [bizName, bizRails],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setRegMsg(
        lang === "es"
          ? `Comercio registrado on-chain (${shortAddress(hash)}).`
          : `Merchant registered on-chain (${shortAddress(hash)}).`
      );
      await refresh();
    } catch (err) {
      setRegMsg(err instanceof Error ? err.message : "Failed to register");
    } finally {
      setRegBusy(false);
    }
  };

  const walletReady = Boolean(address && !isWrongChain);
  const hasOrders = metrics.orders > 0n;
  const hasInstant = metrics.instant > 0n;

  return (
    <div className="space-y-10">
      {/* Header Greeting */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-white">
            {address
              ? `${lang === "es" ? "Hola," : "Hello,"} ${shortAddress(address)}`
              : lang === "es"
                ? "Bienvenido a QoriPay"
                : "Welcome to QoriPay"}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="font-mono-tech inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs text-white/80 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {lang === "es" ? "Actualizar" : "Refresh"}
        </button>
      </div>

      {/* Main Web3 Onboarding + Live Corridors Layout (inspired by clean Web3 dApp dashboards) */}
      <div className="grid gap-10 lg:grid-cols-12">
        {/* Left: PRIMEROS PASOS Vertical Stepper */}
        <div className="lg:col-span-7">
          <div className="border-b border-white/10 pb-3 font-mono-tech text-[11px] text-white/50">
            {lang === "es" ? "Primeros pasos" : "Getting started"}
          </div>

          <div className="mt-6 space-y-6">
            {/* Step 1: Wallet */}
            <div className="relative flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    walletReady
                      ? "border-emerald-400 bg-emerald-400/20 text-emerald-300"
                      : "border-white bg-white/[0.08] text-white"
                  }`}
                >
                  {walletReady ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-white" />}
                </span>
                <span className="mt-2 h-full w-px bg-white/10" />
              </div>
              <div className="pb-4">
                <div className="text-sm font-medium text-white">
                  {lang === "es" ? "Conecta tu wallet en Aevum" : "Connect wallet to Aevum"}
                </div>
                <div className="mt-0.5 text-xs text-white/50">
                  {walletReady
                    ? lang === "es"
                      ? `Conectado en red ${network === "fork" ? "Fork 440050" : "Aevum 44005"}`
                      : `Connected on ${network === "fork" ? "Fork 440050" : "Aevum 44005"}`
                    : lang === "es"
                      ? "Pendiente · MetaMask o Rabby (Chain 44005 / Fork)"
                      : "Pending · MetaMask or Rabby (Chain 44005 / Fork)"}
                </div>
                {!walletReady && (
                  <button
                    type="button"
                    onClick={() => void (address ? switchOrAddChain(network) : connectWallet())}
                    className="cobalt-btn font-mono-tech mt-3 cursor-pointer rounded-xl px-4 py-2 text-xs font-medium"
                  >
                    {address
                      ? lang === "es"
                        ? "Cambiar a red Aevum"
                        : "Switch to Aevum"
                      : lang === "es"
                        ? "Conectar wallet"
                        : "Connect wallet"}
                  </button>
                )}
              </div>
            </div>

            {/* Step 2: Register CoP */}
            <div className="relative flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    isRegisteredMerchant
                      ? "border-emerald-400 bg-emerald-400/20 text-emerald-300"
                      : "border-white/25 bg-transparent text-white/50"
                  }`}
                >
                  {isRegisteredMerchant ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
                <span className="mt-2 h-full w-px bg-white/10" />
              </div>
              <div className="pb-4">
                <div className="text-sm font-medium text-white">
                  {lang === "es"
                    ? "Registra tu comercio (Confirmation of Payee)"
                    : "Register merchant (Confirmation of Payee)"}
                </div>
                <div className="mt-0.5 text-xs text-white/50">
                  {isRegisteredMerchant
                    ? lang === "es"
                      ? "Perfil verificado en el contrato"
                      : "Profile registered on-chain"
                    : lang === "es"
                      ? "Opcional para LP/comercios · Completa el formulario abajo"
                      : "Optional for merchants/LPs · Complete form below"}
                </div>
              </div>
            </div>

            {/* Step 3: Create Escrow */}
            <div className="relative flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    hasOrders
                      ? "border-emerald-400 bg-emerald-400/20 text-emerald-300"
                      : "border-white/25 bg-transparent"
                  }`}
                >
                  {hasOrders ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
                <span className="mt-2 h-full w-px bg-white/10" />
              </div>
              <div className="pb-4">
                <div className="text-sm font-medium text-white">
                  {lang === "es" ? "Crea tu primera orden tUSD8 ↔ Bs" : "Create your first tUSD8 ↔ Bs order"}
                </div>
                <div className="mt-1">
                  <Link href="/ramp" className="font-mono-tech text-xs text-[#FFD25E] hover:underline">
                    {lang === "es" ? "Ir al Conversor →" : "Open Converter →"}
                  </Link>
                </div>
              </div>
            </div>

            {/* Step 4: Checkout API */}
            <div className="relative flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    hasInstant
                      ? "border-emerald-400 bg-emerald-400/20 text-emerald-300"
                      : "border-white/25 bg-transparent"
                  }`}
                >
                  {hasInstant ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
              </div>
              <div>
                <div className="text-sm font-medium text-white">
                  {lang === "es" ? "Prueba el Checkout API estilo Stripe" : "Test Stripe-style Checkout API"}
                </div>
                <div className="mt-1">
                  <Link href="/checkout" className="font-mono-tech text-xs text-[#FFD25E] hover:underline">
                    {lang === "es" ? "Abrir Sandbox API →" : "Open API Sandbox →"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: BOLIVIA RAILS · BOB List */}
        <div className="lg:col-span-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-mono-tech text-[11px] text-white/50">
              {lang === "es" ? "RIELES BOLIVIA · TASA REF" : "BOLIVIA RAILS · REF RATE"}
            </span>
            <Link
              href="/ramp"
              className="font-mono-tech inline-flex items-center gap-1 text-xs text-white/75 hover:text-[#FFD25E]"
            >
              {lang === "es" ? "Operar" : "Trade"} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-3 divide-y divide-white/[0.06]">
            {(Object.keys(BOLIVIA_RAILS) as BoliviaRailId[]).map((id) => {
              const r = BOLIVIA_RAILS[id];
              return (
                <Link
                  key={id}
                  href="/ramp"
                  className="flex items-center justify-between py-3.5 transition hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2B705]/15 font-mono-tech text-[10px] font-semibold text-[#FFD25E]">
                      Bs
                    </span>
                    <div>
                      <div className="text-sm font-medium text-white">{r.shortLabel}</div>
                      <div className="text-[11px] text-white/45">
                        {lang === "es" ? r.bankHintEs : r.bankHintEn}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-tech text-sm font-medium text-white">
                    {DEFAULT_BOB_RATE.toFixed(2)} Bs
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live On-Chain Bento Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#1A1645] p-5">
          <div className="font-mono-tech text-[11px] text-white/50">
            {lang === "es" ? "Volumen Liquidado" : "Settled Volume"}
          </div>
          <div className="font-mono-tech mt-2 text-2xl font-medium text-[#FFD25E]">
            {formatTokenAmount(metrics.volume)} tUSD8
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1645] p-5">
          <div className="font-mono-tech text-[11px] text-white/50">
            {lang === "es" ? "Fees Recaudados" : "Protocol Fees"}
          </div>
          <div className="font-mono-tech mt-2 text-2xl font-medium text-white">
            {formatTokenAmount(metrics.fees)} tUSD8
          </div>
          <div className="font-mono-tech mt-1 text-[11px] text-white/45">
            Rate: {(metrics.feeBps / 100).toFixed(2)}% (Max 5%)
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1645] p-5">
          <div className="font-mono-tech text-[11px] text-white/50">
            {lang === "es" ? "Órdenes / Checkouts" : "Escrows / Instant"}
          </div>
          <div className="font-mono-tech mt-2 text-2xl font-medium text-white">
            {metrics.orders.toString()} / {metrics.instant.toString()}
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1645] p-5">
          <div className="font-mono-tech text-[11px] text-white/50">
            {lang === "es" ? "Reversas (0% fee)" : "Refunds (0% fee)"}
          </div>
          <div className="font-mono-tech mt-2 text-2xl font-medium text-white">
            {metrics.refunds.toString()}
          </div>
          <div className="font-mono-tech mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-400">
            <Shield className="h-3 w-3" />
            {metrics.paused ? "Paused (Refunds Active)" : "Active"}
          </div>
        </div>
      </div>

      {/* Confirmation of Payee Registration & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => void handleRegisterMerchant(e)}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#1A1645] p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2">
            <BadgeCheck className="h-5 w-5 text-[#FFD25E]" />
            <h2 className="font-display text-lg font-medium text-white">
              {lang === "es"
                ? "Registrar Comercio (Confirmation of Payee)"
                : "Register Merchant (Confirmation of Payee)"}
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-white/55">
            {lang === "es"
              ? "Registra tu wallet on-chain para que tus clientes vean tu nombre comercial y rieles de Bolivia antes de firmar pagos."
              : "Register your wallet on-chain so payers verify your business name and supported Bolivian rails."}
          </p>
          <div>
            <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
              {lang === "es" ? "Nombre visible" : "Display name"}
            </label>
            <input
              type="text"
              required
              maxLength={64}
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white outline-none focus:border-[#F2B705]"
            />
          </div>
          <div>
            <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
              {lang === "es" ? "Rieles soportados" : "Supported rails"}
            </label>
            <input
              type="text"
              required
              maxLength={64}
              value={bizRails}
              onChange={(e) => setBizRails(e.target.value)}
              className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white outline-none focus:border-[#F2B705]"
            />
          </div>
          {regMsg && <div className="font-mono-tech text-xs text-emerald-300">{regMsg}</div>}
          <button
            type="submit"
            disabled={regBusy}
            className="cobalt-btn font-mono-tech w-full cursor-pointer rounded-xl py-3 text-xs font-semibold"
          >
            {regBusy ? "..." : lang === "es" ? "Registrar en Aevum" : "Register on Aevum"}
          </button>
        </form>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#1A1645] lg:col-span-7">
          <div className="border-b border-white/10 px-5 py-4 font-mono-tech text-xs text-white/55">
            {lang === "es" ? "Liquidaciones recientes on-chain" : "Recent on-chain settlements"}
          </div>
          {events.length === 0 ? (
            <div className="flex flex-col items-center gap-5 p-10 text-center">
              <div className="opacity-90">
                <Tusd8Coin size={84} />
              </div>
              <p className="max-w-[34ch] text-sm text-white/65">
                {isContractReady
                  ? lang === "es"
                    ? "Tus pagos liquidados aparecerán aquí."
                    : "Your settled payments will show up here."
                  : lang === "es"
                    ? "Configura la dirección del contrato para ver los pagos."
                    : "Set the contract address to see payments."}
              </p>
              {isContractReady && (
                <Link href="/ramp" className="cobalt-btn rounded-full px-5 py-2.5 text-sm">
                  {lang === "es" ? "Crear el primer pago" : "Create the first payment"}
                </Link>
              )}
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {events.map((ev, i) => (
                <div
                  key={`${ev.txHash}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                >
                  <div>
                    <span className="font-mono-tech rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      {ev.kind}
                    </span>
                    <span className="font-mono-tech ml-2 text-white/70">
                      {shortAddress(ev.orderId)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tech font-medium text-white">
                      {formatTokenAmount(ev.amount)} tUSD8
                    </span>
                    {ev.txHash && txExplorerUrl(network, ev.txHash) && (
                      <a
                        href={txExplorerUrl(network, ev.txHash)!}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-1 text-[#FFD25E] underline"
                      >
                        Tx <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
