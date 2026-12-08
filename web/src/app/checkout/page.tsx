"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Code2, Copy, CreditCard, ExternalLink, ShieldCheck, Zap } from "lucide-react";
import { keccak256, toHex, type Address, type Hex } from "viem";
import { useApp } from "@/components/AppContext";
import { AguayoBand, QrGlyph, Tusd8Coin } from "@/components/visuals";
import { SIM_OWNER, feeOf, getMerchant as getSimMerchant, recordPayment, simId } from "@/lib/sim";
import {
  createNetworkClient,
  currencyToBytes3,
  erc20Abi,
  escrowAbi,
  getChainConfig,
  RECEIVE_WITH_AUTH_TYPES,
  formatTokenAmount,
  shortAddress,
  tusd8Domain,
  txExplorerUrl,
} from "@/lib/aevum";
import {
  BOLIVIA_CURRENCY,
  BOLIVIA_RAILS,
  BOLIVIA_SYMBOL,
  DEFAULT_FEE_BPS,
  tusd8FloatToRaw,
  type BoliviaRailId,
} from "@/lib/rates";

function CheckoutContent() {
  const searchParams = useSearchParams();
  const {
    lang,
    network,
    escrowAddress,
    tokenAddress,
    isContractReady,
    address,
    isWrongChain,
    connectWallet,
    switchOrAddChain,
    refreshBalances,
    getWalletClient,
  } = useApp();

  const [apiRail, setApiRail] = useState<BoliviaRailId>("QR_SIMPLE");
  const [apiAmountBob, setApiAmountBob] = useState("139.20");
  const [apiMerchant, setApiMerchant] = useState(
    process.env.NEXT_PUBLIC_DEFAULT_MERCHANT || "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
  );
  const [apiMemo, setApiMemo] = useState("Plan Pro Bolivia · Factura #1042");
  const [apiResponse, setApiResponse] = useState<Record<string, unknown> | null>(null);
  const [snippetTab, setSnippetTab] = useState<"ts" | "php" | "curl">("ts");
  const [copied, setCopied] = useState(false);

  const [orderId, setOrderId] = useState<string>("");
  const [merchant, setMerchant] = useState<string>(apiMerchant);
  const [tusd8Amount, setTusd8Amount] = useState<string>("20.000000");
  const [fiatCents, setFiatCents] = useState<number>(13920);
  const [memo, setMemo] = useState<string>("Plan Pro Bolivia · Factura #1042");
  const [payMode, setPayMode] = useState<"gasless" | "standard">("standard");
  const [merchantName, setMerchantName] = useState<string | null>(null);
  // Only the owner can set `verified`; anyone can self-register a display name.
  const [merchantVerified, setMerchantVerified] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [paidTxHash, setPaidTxHash] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; net: bigint; fee: bigint } | null>(null);

  useEffect(() => {
    const qOrder = searchParams.get("orderId");
    const qMerchant = searchParams.get("merchant");
    const qAmount = searchParams.get("amount");
    const qCents = searchParams.get("fiatCents");
    const qMemo = searchParams.get("memo");
    if (qOrder) setOrderId(qOrder);
    if (qMerchant) setMerchant(qMerchant);
    if (qAmount) setTusd8Amount(qAmount);
    if (qCents) setFiatCents(Number(qCents) || 0);
    if (qMemo) setMemo(qMemo);
  }, [searchParams]);

  useEffect(() => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(merchant)) {
      setMerchantName(null);
      setMerchantVerified(false);
      setProfileLoaded(true);
      return;
    }
    if (!isContractReady) {
      const local = getSimMerchant(merchant);
      setMerchantName(local?.name ?? null);
      setMerchantVerified(Boolean(local?.verified));
      setProfileLoaded(true);
      return;
    }
    const loadMerchant = async () => {
      try {
        const client = createNetworkClient(network);
        const prof = await client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "getMerchant",
          args: [merchant as Address],
        });
        setMerchantName(prof.registered ? prof.displayName : null);
        setMerchantVerified(Boolean(prof.registered && prof.verified));
        setProfileLoaded(true);
      } catch {
        setMerchantName(null);
        setMerchantVerified(false);
        setProfileLoaded(true);
      }
    };
    void loadMerchant();
  }, [isContractReady, network, escrowAddress, merchant]);

  const handleGenerateFromApi = async () => {
    setErrorMsg(null);
    setPaidTxHash(null);
    try {
      const res = await fetch("/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "qp_test_demo_2026",
        },
        body: JSON.stringify({
          rail: apiRail,
          amount: Number(apiAmountBob) || 69.6,
          amountType: "BOB",
          mode: "instant",
          merchant: apiMerchant,
          memo: apiMemo,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        order?: {
          orderId: string;
          merchant: string;
          tusd8Amount: string;
          bobCents: number;
          memo: string;
        };
        error?: string;
      };
      if (!json.ok || !json.order) throw new Error(json.error || "API error");
      setApiResponse(json as unknown as Record<string, unknown>);
      setOrderId(json.order.orderId);
      setMerchant(json.order.merchant);
      setTusd8Amount(json.order.tusd8Amount);
      setFiatCents(json.order.bobCents);
      setMemo(json.order.memo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to call API");
    }
  };

  const handlePayCheckout = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setPaidTxHash(null);

    setReceipt(null);
    if (!isContractReady) {
      // Same steps as the on-chain flow, recorded locally so the dashboard reflects the payment.
      setBusy(true);
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      setStatusMsg(lang === "es" ? "Firmando el pago…" : "Signing the payment…");
      await wait(700);
      setStatusMsg(lang === "es" ? "Confirmando en Aevum…" : "Confirming on Aevum…");
      await wait(900);
      const gross = tusd8FloatToRaw(Number(tusd8Amount) || 0);
      const fee = feeOf(gross);
      const id = simId("checkout");
      recordPayment({
        id,
        merchant,
        merchantLabel: merchantName || undefined,
        payer: address ?? SIM_OWNER,
        amountRaw: gross.toString(),
        feeRaw: fee.toString(),
        fiatCents,
        memo,
        paidAt: Math.floor(Date.now() / 1000),
        source: "checkout",
      });
      setReceipt({ id, net: gross - fee, fee });
      setStatusMsg(null);
      setBusy(false);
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
      const rawAmount = tusd8FloatToRaw(Number(tusd8Amount) || 0);
      const activeOrderId = (
        /^0x[0-9a-fA-F]{64}$/.test(orderId)
          ? orderId
          : keccak256(toHex(`instant-${Date.now()}`))
      ) as Hex;

      if (payMode === "gasless") {
        setStatusMsg(
          lang === "es" ? "Firma EIP-3009 sin gas en tu wallet..." : "Sign gasless EIP-3009 in wallet..."
        );
        // Nonce binds the signature to merchant, amount, currency and memo, so the relayer
        // cannot redirect the payment to another address.
        const signedMemo = (memo || "QoriPay API Checkout").slice(0, 96);
        const nonce = await publicClient.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "instantAuthorizationNonce",
          args: [
            activeOrderId,
            merchant as Address,
            rawAmount,
            currencyToBytes3(BOLIVIA_CURRENCY),
            BigInt(fiatCents),
            signedMemo,
          ],
        });
        const now = Math.floor(Date.now() / 1000);
        const validAfter = BigInt(now - 30);
        const validBefore = BigInt(now + 30 * 60);
        const chainId = getChainConfig(network).id;

        const signature = await wc.signTypedData({
          account: address,
          domain: tusd8Domain(chainId, tokenAddress),
          types: RECEIVE_WITH_AUTH_TYPES,
          primaryType: "ReceiveWithAuthorization",
          message: {
            from: address,
            to: escrowAddress,
            value: rawAmount,
            validAfter,
            validBefore,
            nonce,
          },
        });

        const r = `0x${signature.slice(2, 66)}` as Hex;
        const s = `0x${signature.slice(66, 130)}` as Hex;
        const v = Number.parseInt(signature.slice(130, 132), 16);

        const res = await fetch("/api/relay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            network,
            action: "instantCheckout",
            orderId: activeOrderId,
            from: address,
            merchant,
            amount: rawAmount.toString(),
            fiatCurrency: BOLIVIA_CURRENCY,
            fiatAmountCents: String(fiatCents),
            memo: signedMemo,
            validAfter: validAfter.toString(),
            validBefore: validBefore.toString(),
            v,
            r,
            s,
          }),
        });
        const data = (await res.json()) as { ok: boolean; txHash?: string; error?: string };
        if (!data.ok || !data.txHash) throw new Error(data.error || "Relay failed");
        setPaidTxHash(data.txHash);
        setStatusMsg(lang === "es" ? "Pago liquidado sin gas." : "Gasless payment settled.");
        await refreshBalances();
      } else {
        const allowance = await publicClient.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "allowance",
          args: [address, escrowAddress],
        });
        if (allowance < rawAmount) {
          setStatusMsg(lang === "es" ? "1/2 Aprobando tUSD8..." : "1/2 Approving tUSD8...");
          const approveHash = await wc.writeContract({
            account: address,
            chain: getChainConfig(network),
            address: tokenAddress,
            abi: erc20Abi,
            functionName: "approve",
            args: [escrowAddress, rawAmount],
          });
          await publicClient.waitForTransactionReceipt({ hash: approveHash });
        }

        setStatusMsg(
          lang === "es"
            ? "2/2 Ejecutando instantCheckout (neto + fee atómico)..."
            : "2/2 Executing instantCheckout (atomic net + fee)..."
        );
        const payHash = await wc.writeContract({
          account: address,
          chain: getChainConfig(network),
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "instantCheckout",
          args: [
            activeOrderId,
            merchant as Address,
            rawAmount,
            currencyToBytes3(BOLIVIA_CURRENCY),
            BigInt(fiatCents),
            memo,
          ],
        });
        await publicClient.waitForTransactionReceipt({ hash: payHash });
        setPaidTxHash(payHash);
        setStatusMsg(lang === "es" ? "Pago liquidado on-chain." : "Payment settled on-chain.");
        await refreshBalances();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "https://qoripay-ten.vercel.app";
  const curlSnippet = `curl -X POST ${origin}/api/v1/orders \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: qp_test_demo_2026" \\
  -d '{"rail":"${apiRail}","amount":${Number(apiAmountBob) || 69.6},"amountType":"BOB","mode":"instant","merchant":"${apiMerchant}","memo":"${apiMemo}"}'`;

  const tsSnippet = `import { QoriPayClient } from "./sdk/typescript";

const qoripay = new QoriPayClient({
  baseUrl: "${origin}",
  apiKey: "qp_test_demo_2026",
  webhookSecret: "whsec_demo_qoripay",
});

const order = await qoripay.createPayment({
  amount: ${Number(apiAmountBob) || 69.6},
  amountType: "BOB",
  rail: "${apiRail}",
  merchant: "${apiMerchant}",
  memo: "${apiMemo}",
});
// Redirect buyer to: order.checkoutUrl
// Verify on-chain later: await qoripay.getPaymentStatus(order.orderId, "${network}")`;

  const phpSnippet = `<?php
require_once 'sdk/php/QoriPayClient.php';

$qoripay = new \\QoriPay\\QoriPayClient('${origin}', 'qp_test_demo_2026');
$order = $qoripay->createPayment([
    'amount' => ${Number(apiAmountBob) || 69.6},
    'rail' => '${apiRail}',
    'merchant' => '${apiMerchant}',
    'memo' => '${apiMemo}',
]);
// Redirigir comprador a: $order['checkoutUrl']
// Verificar pago on-chain: $qoripay->getPaymentStatus($order['orderId'], '${network}');`;

  const activeSnippet =
    snippetTab === "ts" ? tsSnippet : snippetTab === "php" ? phpSnippet : curlSnippet;

  const feeVal = ((Number(tusd8Amount) || 0) * DEFAULT_FEE_BPS) / 10_000;
  const netVal = Math.max(0, (Number(tusd8Amount) || 0) - feeVal);

  return (
    <div className="space-y-8">
      <h1 className="font-display text-3xl font-semibold text-white">
        {lang === "es" ? "Cobrar con un link" : "Get paid with a link"}
      </h1>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1645] p-6 xl:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-white">
              <Code2 className="h-4 w-4 text-[#FFD25E]" />
              <h2 className="font-display text-lg font-medium">
                {lang === "es" ? "Crea el cobro" : "Create the charge"}
              </h2>
            </div>
            <span className="font-mono-tech rounded-full bg-[#F2B705]/20 px-2.5 py-1 text-[10px] text-[#FFD25E]">
              POST /api/v1/orders
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
                {lang === "es" ? "Método de pago" : "Payment method"}
              </label>
              <select
                value={apiRail}
                onChange={(e) => setApiRail(e.target.value as BoliviaRailId)}
                className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white"
              >
                {(Object.keys(BOLIVIA_RAILS) as BoliviaRailId[]).map((id) => (
                  <option key={id} value={id}>
                    {BOLIVIA_RAILS[id].shortLabel} (Bs)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
                {lang === "es" ? "Precio en Bolivianos (Bs)" : "Price in Bolivianos (Bs)"}
              </label>
              <input
                type="number"
                value={apiAmountBob}
                onChange={(e) => setApiAmountBob(e.target.value)}
                className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
              {lang === "es" ? "Wallet del comercio" : "Merchant wallet"}
            </label>
            <input
              type="text"
              value={apiMerchant}
              onChange={(e) => setApiMerchant(e.target.value)}
              className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
              {lang === "es" ? "Concepto" : "Description"}
            </label>
            <input
              type="text"
              value={apiMemo}
              onChange={(e) => setApiMemo(e.target.value)}
              className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3 py-2 text-xs text-white"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateFromApi()}
            className="cobalt-btn font-mono-tech w-full cursor-pointer rounded-xl py-3 text-xs font-semibold"
          >
            {lang === "es"
              ? "Crear link de cobro"
              : "Create payment link"}
          </button>

          <div className="rounded-2xl border border-white/10 bg-[#0C0A24] p-4 text-white">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    ["ts", "TypeScript SDK"],
                    ["php", "PHP / Laravel"],
                    ["curl", "cURL"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSnippetTab(key)}
                    className={`font-mono-tech cursor-pointer rounded-md px-2.5 py-1 text-[10px] transition ${
                      snippetTab === key
                        ? "bg-[#F2B705] text-[#16133B] font-semibold"
                        : "bg-white/5 text-white/55 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(activeSnippet);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="font-mono-tech inline-flex cursor-pointer items-center gap-1 text-[10px] text-white/70 hover:text-white"
              >
                {copied ? <Check className="h-3 w-3 text-[#FFD25E]" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="font-hash overflow-x-auto text-[11px] leading-relaxed text-white/75">
              {activeSnippet}
            </pre>
          </div>

          {apiResponse && (
            <div className="rounded-2xl border border-white/10 bg-[#110E2E] p-4">
              <div className="font-mono-tech mb-1.5 text-[10px] text-white/50">
                {lang === "es"
                  ? "Respuesta de la API y webhook firmado"
                  : "API response and signed webhook"}
              </div>
              <pre className="font-hash max-h-48 overflow-auto text-[11px] text-white/80">
                {JSON.stringify(apiResponse, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="space-y-5 rounded-3xl border border-white/10 bg-[#1A1645] p-6 xl:col-span-6 xl:self-start">
          {/* What the buyer sees: a hosted payment sheet */}
          <div className="overflow-hidden rounded-2xl bg-white text-[#16133B]">
            <AguayoBand height={14} id="sheet-band" />
            <div className="grid gap-6 p-6 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`font-display text-lg font-semibold transition-opacity ${profileLoaded ? "opacity-100" : "opacity-0"}`}>
                    {merchantName || shortAddress(merchant)}
                  </span>
                  {merchantVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#19A974]/12 px-2 py-0.5 text-[11px] font-semibold text-[#0F7A52]">
                      <ShieldCheck className="h-3 w-3" />
                      {lang === "es" ? "Verificado" : "Verified"}
                    </span>
                  ) : !profileLoaded ? null : (
                    <span className="inline-flex items-center rounded-full bg-[#F26B1D]/12 px-2 py-0.5 text-[11px] font-semibold text-[#A8440C]">
                      {lang === "es" ? "Sin verificar" : "Unverified"}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-sm text-[#16133B]/60">{memo}</div>
                <div className="font-display tabular mt-5 text-4xl font-semibold">
                  {BOLIVIA_SYMBOL} {(fiatCents / 100).toFixed(2)}
                </div>
                <div className="tabular mt-1 text-sm text-[#16133B]/60">
                  = {Number(tusd8Amount).toFixed(2)} tUSD8
                </div>
              </div>
              <div className="mx-auto rounded-xl border border-[#16133B]/10 p-2">
                <QrGlyph size={132} seed={Math.round(fiatCents) % 97 || 7} />
              </div>
            </div>
            <div className="tabular flex justify-between border-t border-[#16133B]/10 px-6 py-3 text-xs text-[#16133B]/60">
              <span>{lang === "es" ? "Comercio recibe" : "Merchant receives"} {netVal.toFixed(4)} tUSD8</span>
              <span>{lang === "es" ? "Tarifa" : "Fee"} {feeVal.toFixed(4)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPayMode("standard")}
              className={`font-mono-tech cursor-pointer rounded-xl border px-3 py-2 text-[11px] ${
                payMode === "standard"
                  ? "border-[#F2B705] bg-[#F2B705]/20 text-white"
                  : "border-white/10 text-white/65"
              }`}
            >
              {lang === "es" ? "Con mi wallet" : "With my wallet"}
            </button>
            <button
              type="button"
              onClick={() => setPayMode("gasless")}
              className={`font-mono-tech flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 py-2 text-[11px] ${
                payMode === "gasless"
                  ? "border-[#F2B705] bg-[#F2B705]/20 text-white"
                  : "border-white/10 text-white/65"
              }`}
            >
              <Zap className="h-3 w-3 text-[#FFD25E]" />
              {lang === "es" ? "Sin gas" : "Gasless"}
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {statusMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePayCheckout()}
            className="cobalt-btn font-mono-tech w-full cursor-pointer rounded-xl py-3.5 text-xs font-semibold"
          >
            {busy
              ? lang === "es"
                ? "Procesando…"
                : "Processing…"
              : lang === "es"
                ? `Pagar ${Number(tusd8Amount).toFixed(2)} tUSD8 ahora`
                : `Pay ${Number(tusd8Amount).toFixed(2)} tUSD8 now`}
          </button>

          {receipt && (
            <div role="status" className="flex items-center gap-4 rounded-2xl bg-[#19A974]/12 p-4">
              <Tusd8Coin size={44} />
              <div className="text-sm text-[#BDF3DA]">
                <div className="font-semibold text-white">
                  {lang === "es" ? "Pago recibido" : "Payment received"} · {BOLIVIA_SYMBOL} {(fiatCents / 100).toFixed(2)}
                </div>
                <div className="tabular mt-0.5">
                  {lang === "es" ? "El comercio recibe" : "Merchant receives"} {formatTokenAmount(receipt.net, undefined, 4)} tUSD8 ·{" "}
                  {lang === "es" ? "tarifa" : "fee"} {formatTokenAmount(receipt.fee, undefined, 4)}
                </div>
                <div className="font-hash mt-1 text-[11px] text-white/50">{receipt.id}</div>
              </div>
            </div>
          )}

          {paidTxHash && (
            <div className="font-mono-tech flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <span>Tx: {shortAddress(paidTxHash)}</span>
              {txExplorerUrl(network, paidTxHash) && (
                <a
                  href={txExplorerUrl(network, paidTxHash)!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="p-8 font-mono-tech text-xs text-white/60">Loading checkout...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}
