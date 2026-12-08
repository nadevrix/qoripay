"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw, Search } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VaultGlyph } from "@/components/visuals";
import {
  createNetworkClient,
  escrowAbi,
  formatTokenAmount,
  getDeployBlock,
  getLogsChunked,
  shortAddress,
} from "@/lib/aevum";

interface ListedOrder {
  orderId: string;
  direction: number;
  amount: bigint;
  depositor: string;
  rail: string;
  txHash: string;
  simulated?: boolean;
}

export default function OrdersIndexPage() {
  const router = useRouter();
  const { lang, network, escrowAddress, isContractReady } = useApp();
  const [searchId, setSearchId] = useState("");
  const [orders, setOrders] = useState<ListedOrder[]>([]);
  const [loading, setLoading] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    const results: ListedOrder[] = [];

    if (typeof window !== "undefined") {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith("qoripay_order_")) {
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || "{}");
            if (parsed.orderId) {
              results.push({
                orderId: parsed.orderId,
                direction: Number(parsed.direction ?? 0),
                amount: BigInt(parsed.amountRaw ?? "0"),
                depositor: parsed.depositor ?? "",
                rail: parsed.paymentRail ?? "QR Simple",
                txHash: "",
                simulated: true,
              });
            }
          } catch {
            // ignore malformed local entry
          }
        }
      }
    }

    if (isContractReady) {
      try {
        const client = createNetworkClient(network);
        const logs = await getLogsChunked(client, {
          address: escrowAddress,
          event: escrowAbi.find((item) => item.type === "event" && item.name === "OrderCreated"),
          fromBlock: getDeployBlock(network),
        });
        for (const log of logs.reverse().slice(0, 20)) {
          const args = (log as unknown as { args: Record<string, unknown> }).args;
          results.push({
            orderId: String(args.orderId),
            direction: Number(args.direction ?? 0),
            amount: BigInt((args.amount as bigint) ?? 0n),
            depositor: String(args.depositor),
            rail: String(args.paymentRail ?? "QR Simple"),
            txHash: log.transactionHash ?? "",
          });
        }
      } catch {
        // RPC offline
      }
    }

    setOrders(results);
    setLoading(false);
  };

  useEffect(() => {
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network, isContractReady, escrowAddress]);

  const handleOpen = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchId.trim()) {
      router.push(`/orders/${searchId.trim()}`);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold text-white">
          {lang === "es" ? "Órdenes" : "Orders"}
        </h1>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="font-mono-tech inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs text-white/80 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {lang === "es" ? "Actualizar" : "Refresh"}
        </button>
      </div>

      <form
        onSubmit={handleOpen}
        className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#1A1645] p-4 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-white/40" />
          <input
            type="text"
            value={searchId}
            onChange={(e) => setSearchId(e.target.value)}
            placeholder={
              lang === "es" ? "Pega el ID de una orden (0x…)" : "Paste an order ID (0x…)"
            }
            className="font-mono-tech w-full rounded-xl border border-white/10 bg-[#110E2E] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-[#F2B705]"
          />
        </div>
        <button
          type="submit"
          className="cobalt-btn font-mono-tech cursor-pointer rounded-xl px-5 py-2 text-xs font-semibold"
        >
          {lang === "es" ? "Abrir orden" : "Open order"}
        </button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#1A1645]">
        <div className="border-b border-white/10 px-5 py-3.5 font-mono-tech text-xs text-white/55">
          {lang === "es" ? "Recientes" : "Recent"}
        </div>
        {orders.length === 0 ? (
          <div className="flex flex-col items-center gap-5 p-12 text-center">
            <div className="rounded-2xl bg-white p-3">
              <VaultGlyph size={72} />
            </div>
            <p className="max-w-[36ch] text-sm text-white/65">
              {lang === "es"
                ? "Tus órdenes en escrow aparecerán aquí."
                : "Your escrow orders will show up here."}
            </p>
            <Link href="/ramp" className="cobalt-btn rounded-full px-5 py-2.5 text-sm">
              {lang === "es" ? "Crear una orden" : "Create an order"}
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {orders.map((o) => (
              <Link
                key={o.orderId}
                href={`/orders/${o.orderId}`}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-white/[0.03]"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-xs font-semibold text-white">
                      {shortAddress(o.orderId)}
                    </span>
                    <span className="font-mono-tech rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-white/80">
                      {o.direction === 0 ? "tUSD8 → Bs (BOB)" : "Bs (BOB) → tUSD8"}
                    </span>
                    <span className="font-mono-tech text-[10px] text-white/50">{o.rail}</span>
                    {o.simulated && (
                      <span className="font-mono-tech rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                        DEMO SIM
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tech text-[11px] text-white/50">
                    Depositor: {shortAddress(o.depositor)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-tech text-sm font-medium text-[#FFD25E]">
                    {formatTokenAmount(o.amount)} tUSD8
                  </span>
                  <ArrowRight className="h-4 w-4 text-white/45" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
