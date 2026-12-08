"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { Hex } from "viem";
import { useApp } from "@/components/AppContext";
import { AguayoBand, QrGlyph, Tusd8Coin } from "@/components/visuals";
import {
  createNetworkClient,
  escrowAbi,
  formatTokenAmount,
  getChainConfig,
  shortAddress,
  txExplorerUrl,
  ZERO_ADDRESS,
} from "@/lib/aevum";
import { BOLIVIA_RAILS, formatBobCents, type BoliviaRailId } from "@/lib/rates";

interface OrderState {
  orderId: string;
  direction: number;
  status: number;
  depositor: string;
  beneficiary: string;
  merchant: string;
  amount: bigint;
  feeAmount: bigint;
  fiatAmountCents: bigint;
  createdAt: number;
  expiresAt: number;
  paymentRail: string;
  railId?: BoliviaRailId;
  fiatReference: string;
  simulated?: boolean;
}

const STATUS_NAMES_ES = ["Ninguno", "Bloqueado en Escrow", "Comprobante Bs Enviado", "Liquidado", "Revertido (0% fee)"];
const STATUS_NAMES_EN = ["None", "Locked in Escrow", "Bs Reference Submitted", "Settled", "Refunded (0% fee)"];

/** Stable decorative QR seed from any order id (hex or demo_ ids). */
function qrSeed(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 233280;
  return h || 7;
}

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";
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

  const [order, setOrder] = useState<OrderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [fiatRefInput, setFiatRefInput] = useState("QR-BO-2026-884120");
  const [busy, setBusy] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (orderId.startsWith("demo_") && typeof window !== "undefined") {
      const raw = localStorage.getItem(`qoripay_order_${orderId}`);
      if (raw) {
        const d = JSON.parse(raw);
        setOrder({
          orderId: d.orderId,
          direction: Number(d.direction),
          status: Number(d.status),
          depositor: d.depositor,
          beneficiary: d.beneficiary,
          merchant: d.merchant,
          amount: BigInt(d.amountRaw),
          feeAmount: BigInt(d.feeRaw),
          fiatAmountCents: BigInt(d.fiatCents),
          createdAt: Number(d.createdAt),
          expiresAt: Number(d.expiresAt),
          paymentRail: d.paymentRail,
          railId: d.railId,
          fiatReference: d.fiatReference || "",
          simulated: true,
        });
      }
      setLoading(false);
      return;
    }

    if (isContractReady && /^0x[0-9a-fA-F]{64}$/.test(orderId)) {
      try {
        const client = createNetworkClient(network);
        const res = await client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "getOrder",
          args: [orderId as Hex],
        });
        if (res.status !== 0 && res.depositor !== ZERO_ADDRESS) {
          setOrder({
            orderId: res.orderId,
            direction: Number(res.direction),
            status: Number(res.status),
            depositor: res.depositor,
            beneficiary: res.beneficiary,
            merchant: res.merchant,
            amount: res.amount,
            feeAmount: res.feeAmount,
            fiatAmountCents: res.fiatAmountCents,
            createdAt: Number(res.createdAt),
            expiresAt: Number(res.expiresAt),
            paymentRail: res.paymentRail,
            fiatReference: res.fiatReference,
          });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load order");
      }
    }
    setLoading(false);
  }, [orderId, isContractReady, network, escrowAddress]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const updateDemoOrder = (patch: Partial<Record<string, unknown>>) => {
    const raw = localStorage.getItem(`qoripay_order_${orderId}`);
    if (!raw) return;
    const updated = { ...JSON.parse(raw), ...patch };
    localStorage.setItem(`qoripay_order_${orderId}`, JSON.stringify(updated));
    void loadOrder();
  };

  const handleSubmitReference = async () => {
    if (!order) return;
    setErrorMsg(null);
    if (order.simulated) {
      updateDemoOrder({ status: 2, fiatReference: fiatRefInput });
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
    setBusy(true);
    try {
      const publicClient = createNetworkClient(network);
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "submitFiatReference",
        args: [orderId as Hex, fiatRefInput],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      await loadOrder();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit reference");
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async () => {
    if (!order) return;
    setErrorMsg(null);
    if (order.simulated) {
      updateDemoOrder({ status: 3 });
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
    setBusy(true);
    try {
      const publicClient = createNetworkClient(network);
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "confirmAndSettle",
        args: [orderId as Hex],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      await loadOrder();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Settle failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async () => {
    if (!order) return;
    setErrorMsg(null);
    if (order.simulated) {
      updateDemoOrder({ status: 4 });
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
    setBusy(true);
    try {
      const publicClient = createNetworkClient(network);
      const hash = await wc.writeContract({
        account: address,
        chain: getChainConfig(network),
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "refundOrder",
        args: [orderId as Hex],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      await loadOrder();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Refund failed (check expiry or permissions)");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="font-mono-tech rounded-2xl border border-white/10 bg-[#1A1645] p-10 text-center text-xs text-white/60">
        {lang === "es" ? "Cargando estado desde Aevum..." : "Loading order state from Aevum..."}
      </div>
    );
  }

  if (!order) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#1A1645] p-8 text-center">
        <p className="text-sm text-white/70">
          {lang === "es" ? "Orden no encontrada en la red seleccionada." : "Order not found on this network."}
        </p>
        <Link href="/orders" className="font-mono-tech mt-4 inline-block text-xs text-[#FFD25E] underline">
          ← {lang === "es" ? "Volver a Órdenes" : "Back to Orders"}
        </Link>
      </div>
    );
  }

  const railInfo =
    order.railId && BOLIVIA_RAILS[order.railId]
      ? BOLIVIA_RAILS[order.railId]
      : order.paymentRail.toLowerCase().includes("ach")
        ? BOLIVIA_RAILS.ACH_BANK
        : order.paymentRail.toLowerCase().includes("móvil") ||
            order.paymentRail.toLowerCase().includes("mobile")
          ? BOLIVIA_RAILS.MOBILE_WALLET
          : BOLIVIA_RAILS.QR_SIMPLE;

  const statusText = (lang === "es" ? STATUS_NAMES_ES : STATUS_NAMES_EN)[order.status] ?? "Unknown";
  const netAmount = order.amount - order.feeAmount;
  const nowSec = Math.floor(Date.now() / 1000);
  const expired = nowSec > order.expiresAt;

  return (
    <div className="space-y-6">
      <Link
        href="/orders"
        className="font-mono-tech inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {lang === "es" ? "Todas las órdenes" : "All orders"}
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 rounded-3xl border border-white/10 bg-[#1A1645] p-6 lg:col-span-7 lg:self-start">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-sm text-white/55">
                {order.direction === 0 ? "tUSD8 → Bs" : "Bs → tUSD8"}
              </div>
              <h1 className="font-display mt-1 text-3xl font-semibold text-white">{statusText}</h1>
            </div>
            {order.simulated && (
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/70">
                {lang === "es" ? "Demo simulada" : "Simulated demo"}
              </span>
            )}
          </div>

          {/* Status track: a real sequence, so it is drawn as one */}
          <ol className="grid grid-cols-3 gap-2" aria-label={lang === "es" ? "Estado de la orden" : "Order status"}>
            {[
              { key: "lock", es: "Bloqueado", en: "Locked", done: order.status >= 1 },
              { key: "ref", es: "Comprobante Bs", en: "Bs receipt", done: order.status === 2 || (order.status === 3 && !!order.fiatReference) },
              {
                key: "end",
                es: order.status === 4 ? "Devuelto" : "Liquidado",
                en: order.status === 4 ? "Refunded" : "Settled",
                done: order.status >= 3,
              },
            ].map((step, i) => {
              const tone =
                step.key === "end" && order.status === 4
                  ? "bg-[#E0337A]"
                  : step.done
                    ? step.key === "end"
                      ? "bg-[#19A974]"
                      : "bg-[#F2B705]"
                    : "bg-white/12";
              return (
                <li key={step.key}>
                  <div className={`h-1.5 rounded-full ${tone}`} />
                  <div className={`mt-2 flex items-center gap-1.5 text-xs ${step.done ? "text-white" : "text-white/40"}`}>
                    <span className="tabular text-white/40">{i + 1}</span>
                    {lang === "es" ? step.es : step.en}
                  </div>
                </li>
              );
            })}
          </ol>

          {/* The money, drawn */}
          <div className="flex flex-wrap items-center gap-6 rounded-2xl bg-[#0C0A24] p-6 xl:flex-nowrap">
            <div className="flex items-center gap-4">
              <Tusd8Coin size={64} />
              <div>
                <div className="font-display tabular text-2xl font-semibold text-white">
                  {formatTokenAmount(order.amount)}
                </div>
                <div className="text-xs text-white/50">
                  {order.status >= 3 ? "tUSD8" : `tUSD8 ${lang === "es" ? "en el contrato" : "in the contract"}`}
                </div>
              </div>
            </div>
            <ArrowLeftRight className="h-5 w-5 text-[#FFD25E]" aria-hidden />
            <div className="min-w-0">
              <div className="font-display tabular text-2xl font-semibold text-[#FFD25E]">
                {formatBobCents(order.fiatAmountCents)}
              </div>
              <div className="truncate text-xs text-white/50">
                {lang === "es" ? "en bolivianos" : "in bolivianos"} · {order.paymentRail}
              </div>
            </div>
          </div>

          {(order.status === 1 || order.status === 2) && (
            <div>
              <div className="flex justify-between text-xs text-white/55">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {expired
                    ? lang === "es"
                      ? "Vencida: cualquiera puede devolver los fondos"
                      : "Expired: anyone can trigger the refund"
                    : lang === "es"
                      ? `Vence a las ${new Date(order.expiresAt * 1000).toLocaleTimeString()}`
                      : `Expires at ${new Date(order.expiresAt * 1000).toLocaleTimeString()}`}
                </span>
                <span className="tabular">
                  {lang === "es" ? "Neto" : "Net"} {formatTokenAmount(netAmount)} · {lang === "es" ? "tarifa" : "fee"}{" "}
                  {formatTokenAmount(order.feeAmount)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full ${expired ? "bg-[#E0337A]" : "bg-[#F2B705]"}`}
                  style={{
                    width: `${Math.min(100, Math.max(0, ((nowSec - order.createdAt) / Math.max(1, order.expiresAt - order.createdAt)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            {[
              { k: lang === "es" ? "Deposita" : "Depositor", v: shortAddress(order.depositor) },
              { k: lang === "es" ? "Recibe" : "Beneficiary", v: shortAddress(order.beneficiary) },
              { k: "Order ID", v: shortAddress(order.orderId) },
            ].map((row) => (
              <div key={row.k}>
                <dt className="text-xs text-white/45">{row.k}</dt>
                <dd className="font-hash mt-0.5 text-[13px] text-white/85">{row.v}</dd>
              </div>
            ))}
            {order.fiatReference && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-white/45">{lang === "es" ? "Comprobante Bs" : "Bs receipt"}</dt>
                <dd className="font-hash mt-0.5 text-[13px] text-[#7FE0B5]">{order.fiatReference}</dd>
              </div>
            )}
          </dl>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {txHash && (
            <div className="font-mono-tech flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <span>Tx: {shortAddress(txHash)}</span>
              {txExplorerUrl(network, txHash) && (
                <a
                  href={txExplorerUrl(network, txHash)!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {(order.status === 1 || order.status === 2) && (
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSettle()}
                className="cobalt-btn font-mono-tech flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-semibold"
              >
                <CheckCircle2 className="h-4 w-4" />
                {lang === "es" ? "Confirmar Bs y Liberar tUSD8" : "Confirm Bs & Settle tUSD8"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRefund()}
                className="font-mono-tech flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-5 py-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
              >
                <RotateCcw className="h-4 w-4" />
                {lang === "es" ? "Revertir (0% Fee)" : "Refund (0% Fee)"}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1645] p-6 lg:col-span-5 lg:self-start">
          <div className="overflow-hidden rounded-2xl bg-white text-[#16133B]">
            <AguayoBand height={12} id="receipt-band" />
            <div className="p-5 text-center">
              <div className="text-sm font-semibold">{railInfo.sampleAccountLabel}</div>
              <div className="font-hash mt-1 text-xs text-[#16133B]/60">{railInfo.sampleAccountValue}</div>
              <div className="mx-auto mt-4 w-fit rounded-xl border border-[#16133B]/10 p-2">
                <QrGlyph size={150} seed={qrSeed(order.orderId)} />
              </div>
              <div className="font-display tabular mt-4 text-3xl font-semibold">
                {formatBobCents(order.fiatAmountCents)}
              </div>
              <div className="mt-3 inline-flex rounded-full bg-[#16133B]/[0.06] px-3 py-1 text-[11px] text-[#16133B]/60">
                {lang === "es" ? "Riel bancario simulado en testnet" : "Bank rail simulated on testnet"}
              </div>
            </div>
          </div>

          {order.status === 1 && (
            <div className="space-y-3 pt-2">
              <label className="font-mono-tech block text-[11px] text-white/55">
                {lang === "es" ? "Comprobante / Nro. Operación Bs" : "Bolivian Transfer Reference"}
              </label>
              <input
                type="text"
                value={fiatRefInput}
                onChange={(e) => setFiatRefInput(e.target.value)}
                className="font-mono-tech w-full rounded-xl border border-white/15 bg-[#110E2E] px-3 py-2 text-xs text-white outline-none focus:border-[#F2B705]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitReference()}
                className="font-mono-tech flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-4 py-3 text-xs font-medium text-white transition hover:bg-white/10"
              >
                <ShieldCheck className="h-4 w-4 text-[#FFD25E]" />
                {lang === "es"
                  ? "Registrar Referencia Bs On-Chain"
                  : "Submit Bs Reference On-Chain"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
