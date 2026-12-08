"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, BadgeCheck, CheckCircle2, ExternalLink } from "lucide-react";
import { keccak256, toHex, type Address, type Hex } from "viem";
import { useApp } from "@/components/AppContext";
import { getMerchant as getSimMerchant } from "@/lib/sim";
import { AguayoBand, BsNote, QrGlyph, SplitGlyph, Tusd8Coin, VaultGlyph } from "@/components/visuals";
import {
  createNetworkClient,
  currencyToBytes3,
  erc20Abi,
  escrowAbi,
  getChainConfig,
  RECEIVE_WITH_AUTH_TYPES,
  shortAddress,
  tusd8Domain,
  txExplorerUrl,
  ZERO_ADDRESS,
} from "@/lib/aevum";
import {
  BOLIVIA_CURRENCY,
  BOLIVIA_RAILS,
  BOLIVIA_SYMBOL,
  DEFAULT_BOB_RATE,
  DEFAULT_FEE_BPS,
  quoteBobToTusd8,
  quoteTusd8ToBob,
  tusd8FloatToRaw,
  type BoliviaRailId,
} from "@/lib/rates";

const DEMO_DEFAULT_MERCHANT =
  (process.env.NEXT_PUBLIC_DEFAULT_MERCHANT as Address | undefined) ||
  "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

export default function RampPage() {
  const router = useRouter();
  const {
    lang,
    t,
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

  const [direction, setDirection] = useState<0 | 1>(0);
  const [railId, setRailId] = useState<BoliviaRailId>("QR_SIMPLE");
  const [inputAmount, setInputAmount] = useState<string>("50");
  const [simRate, setSimRate] = useState<string>(String(DEFAULT_BOB_RATE));
  const [merchant, setMerchant] = useState<string>(DEMO_DEFAULT_MERCHANT);
  const [beneficiary, setBeneficiary] = useState<string>("");
  const [payMode, setPayMode] = useState<"gasless" | "standard">("standard");
  const [ttlMinutes, setTtlMinutes] = useState<number>(30);
  const [feeBps, setFeeBps] = useState<number>(DEFAULT_FEE_BPS);
  const [copStatus, setCopStatus] = useState<{
    registered: boolean;
    verified: boolean;
    displayName: string;
    rails: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{ orderId: string; txHash?: string } | null>(
    null
  );

  useEffect(() => {
    if (address && !beneficiary) {
      setBeneficiary(address);
    }
  }, [address, beneficiary]);

  useEffect(() => {
    if (!isContractReady) {
      const local = /^0x[0-9a-fA-F]{40}$/.test(merchant.trim()) ? getSimMerchant(merchant.trim()) : null;
      setCopStatus(
        local ? { registered: true, verified: local.verified, displayName: local.name, rails: local.rails } : null
      );
      return;
    }
    let cancelled = false;
    const loadChainInfo = async () => {
      try {
        const client = createNetworkClient(network);
        const chainFee = await client.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "feeBps",
        });
        if (!cancelled) setFeeBps(Number(chainFee));

        if (/^0x[0-9a-fA-F]{40}$/.test(merchant.trim())) {
          const prof = await client.readContract({
            address: escrowAddress,
            abi: escrowAbi,
            functionName: "getMerchant",
            args: [merchant.trim() as Address],
          });
          if (!cancelled) {
            setCopStatus({
              registered: prof.registered,
              verified: prof.verified,
              displayName: prof.displayName,
              rails: prof.supportedRails,
            });
          }
        }
      } catch {
        if (!cancelled) setCopStatus(null);
      }
    };
    void loadChainInfo();
    return () => {
      cancelled = true;
    };
  }, [isContractReady, network, escrowAddress, merchant]);

  const numericInput = Number(inputAmount) || 0;
  const numericRate = Number(simRate) > 0 ? Number(simRate) : DEFAULT_BOB_RATE;
  const selectedRail = BOLIVIA_RAILS[railId];

  const quote = useMemo(() => {
    return direction === 0
      ? quoteTusd8ToBob(numericInput, numericRate, feeBps)
      : quoteBobToTusd8(numericInput, numericRate, feeBps);
  }, [direction, numericInput, numericRate, feeBps]);

  const handleToggleDirection = () => {
    setDirection((prev) => (prev === 0 ? 1 : 0));
    setInputAmount(direction === 0 ? "350" : "50");
    setCreatedResult(null);
    setErrorMsg(null);
  };

  const handleCreateOrder = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setCreatedResult(null);

    if (quote.grossTusd8 <= 0) {
      setErrorMsg(lang === "es" ? "Ingresa un monto mayor a 0." : "Enter an amount greater than 0.");
      return;
    }

    if (!isContractReady) {
      const demoId = `demo_${Date.now().toString(36)}`;
      const demoOrder = {
        orderId: demoId,
        direction,
        status: 1,
        depositor: address || "0xDemoUser00000000000000000000000000000001",
        beneficiary:
          direction === 0 ? merchant : beneficiary || "0xDemoUser00000000000000000000000000000001",
        merchant,
        amountRaw: tusd8FloatToRaw(quote.grossTusd8).toString(),
        feeRaw: tusd8FloatToRaw(quote.feeTusd8).toString(),
        railId,
        currency: BOLIVIA_CURRENCY,
        fiatCents: quote.bobCents,
        paymentRail: lang === "es" ? selectedRail.labelEs : selectedRail.labelEn,
        fiatReference: "",
        createdAt: Math.floor(Date.now() / 1000),
        expiresAt: Math.floor(Date.now() / 1000) + ttlMinutes * 60,
        simulated: true,
      };
      localStorage.setItem(`qoripay_order_${demoId}`, JSON.stringify(demoOrder));
      router.push(`/orders/${demoId}`);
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
    if (!/^0x[0-9a-fA-F]{40}$/.test(merchant.trim()) || merchant.trim() === ZERO_ADDRESS) {
      setErrorMsg(lang === "es" ? "Dirección de comercio/LP inválida." : "Invalid merchant/LP address.");
      return;
    }

    const finalBeneficiary =
      direction === 0 ? (merchant.trim() as Address) : ((beneficiary.trim() || address) as Address);

    const walletClient = getWalletClient();
    if (!walletClient) return;

    setSubmitting(true);
    try {
      const publicClient = createNetworkClient(network);
      const rawAmount = tusd8FloatToRaw(quote.grossTusd8);
      const randBytes = new Uint8Array(32);
      crypto.getRandomValues(randBytes);
      const orderId = keccak256(toHex(randBytes)) as Hex;
      const railLabel = selectedRail.shortLabel;

      if (payMode === "gasless") {
        setStatusMsg(
          lang === "es"
            ? "Solicitando firma EIP-3009 sin gas en tu wallet..."
            : "Requesting gasless EIP-3009 signature in wallet..."
        );
        // Nonce binds the signature to every order parameter (merchant, beneficiary, direction,
        // amount, TTL, rail), so the relayer cannot swap the counterparty.
        const signedParams = {
          direction,
          merchant: merchant.trim() as Address,
          beneficiary: finalBeneficiary,
          amount: rawAmount,
          fiatCurrency: currencyToBytes3(BOLIVIA_CURRENCY),
          fiatAmountCents: BigInt(quote.bobCents),
          ttlSeconds: BigInt(ttlMinutes * 60),
          paymentRail: railLabel.slice(0, 48),
        };
        const nonce = await publicClient.readContract({
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "orderAuthorizationNonce",
          args: [orderId, signedParams],
        });
        const now = Math.floor(Date.now() / 1000);
        const validAfter = BigInt(now - 30);
        const validBefore = BigInt(now + 30 * 60);
        const chainId = getChainConfig(network).id;

        const signature = await walletClient.signTypedData({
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
            action: "createOrder",
            orderId,
            from: address,
            merchant: merchant.trim(),
            beneficiary: finalBeneficiary,
            direction,
            amount: rawAmount.toString(),
            fiatCurrency: BOLIVIA_CURRENCY,
            fiatAmountCents: String(quote.bobCents),
            ttlSeconds: ttlMinutes * 60,
            paymentRail: railLabel,
            validAfter: validAfter.toString(),
            validBefore: validBefore.toString(),
            v,
            r,
            s,
          }),
        });
        const data = (await res.json()) as { ok: boolean; txHash?: string; error?: string };
        if (!data.ok || !data.txHash) throw new Error(data.error || "Relayer error");
        setCreatedResult({ orderId, txHash: data.txHash });
        setStatusMsg(lang === "es" ? "Orden bloqueada on-chain." : "Order locked on-chain.");
        await refreshBalances();
      } else {
        const allowance = await publicClient.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "allowance",
          args: [address, escrowAddress],
        });

        if (allowance < rawAmount) {
          setStatusMsg(
            lang === "es"
              ? "Paso 1/2: Aprobando tUSD8 para Escrow..."
              : "Step 1/2: Approving tUSD8 for Escrow..."
          );
          const approveHash = await walletClient.writeContract({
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
            ? "Paso 2/2: Bloqueando tUSD8 en QoriPayEscrow..."
            : "Step 2/2: Locking tUSD8 in QoriPayEscrow..."
        );

        const lockHash = await walletClient.writeContract({
          account: address,
          chain: getChainConfig(network),
          address: escrowAddress,
          abi: escrowAbi,
          functionName: "createOrder",
          args: [
            orderId,
            {
              direction,
              merchant: merchant.trim() as Address,
              beneficiary: finalBeneficiary,
              amount: rawAmount,
              fiatCurrency: currencyToBytes3(BOLIVIA_CURRENCY),
              fiatAmountCents: BigInt(quote.bobCents),
              ttlSeconds: BigInt(ttlMinutes * 60),
              paymentRail: railLabel,
            },
          ],
        });
        await publicClient.waitForTransactionReceipt({ hash: lockHash });
        setCreatedResult({ orderId, txHash: lockHash });
        setStatusMsg(lang === "es" ? "Orden bloqueada on-chain." : "Order locked on-chain.");
        await refreshBalances();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Transaction failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold text-white">
          {lang === "es" ? "Convertir" : "Convert"}
        </h1>
        <button
          type="button"
          onClick={handleToggleDirection}
          className="font-mono-tech flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition hover:border-[#F2B705]"
        >
          <ArrowDownUp className="h-3.5 w-3.5 text-[#FFD25E]" />
          {direction === 0 ? t.swap.offramp : t.swap.onramp}
        </button>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-3xl border border-white/10 bg-[#1A1645] p-6 xl:col-span-7">
          <div>
            <label className="font-mono-tech mb-2 block text-[11px] text-white/50">
              {t.swap.corridor}
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(Object.keys(BOLIVIA_RAILS) as BoliviaRailId[]).map((id) => {
                const r = BOLIVIA_RAILS[id];
                const selected = railId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRailId(id)}
                    className={`cursor-pointer rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-[#F2B705] bg-[#F2B705]/15 text-white"
                        : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25"
                    }`}
                  >
                    <div className="font-mono-tech flex items-center justify-between text-xs font-semibold">
                      <span>{r.shortLabel}</span>
                      <span className={selected ? "text-[#FFD25E]" : "text-white/40"}>BOB</span>
                    </div>
                    <div className="mt-1 truncate text-[10px] text-white/55">
                      {lang === "es" ? r.bankHintEs : r.bankHintEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#110E2E] p-4">
              <div className="font-mono-tech flex justify-between text-[10px] text-white/50">
                <span>{direction === 0 ? t.swap.youLock : t.swap.youSendFiat}</span>
                <span>{direction === 0 ? "tUSD8" : "BOB"}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={inputAmount}
                  onChange={(e) => setInputAmount(e.target.value)}
                  className="font-mono-tech w-full bg-transparent text-2xl font-medium text-white outline-none"
                />
                <span className="font-mono-tech shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold">
                  {direction === 0 ? "tUSD8" : "Bs."}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#F2B705]/35 bg-[#0C0A24] p-4">
              <div className="font-mono-tech flex justify-between text-[10px] text-white/50">
                <span>{t.swap.youReceive}</span>
                <span>{direction === 0 ? "BOB" : "tUSD8"}</span>
              </div>
              <div className="mt-2">
                <div className="font-mono-tech text-2xl font-medium text-[#FFD25E]">
                  {direction === 0
                    ? `${BOLIVIA_SYMBOL} ${quote.bobAmount.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : `${quote.netTusd8.toFixed(4)} tUSD8`}
                </div>
                <div className="font-mono-tech mt-1 text-[11px] text-white/55">
                  Fee ({(feeBps / 100).toFixed(2)}%): {quote.feeTusd8.toFixed(4)} tUSD8
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
                {t.swap.counterparty}
              </label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="0x..."
                className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#F2B705]"
              />
              {copStatus && (
                <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                  {copStatus.verified ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                      <BadgeCheck className="h-4 w-4" />
                      {t.swap.copVerified}: {copStatus.displayName}
                    </span>
                  ) : copStatus.registered ? (
                    <span className="inline-flex items-center gap-1 text-[#FFD25E]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t.swap.copRegistered}: {copStatus.displayName}
                    </span>
                  ) : (
                    <span className="text-white/45">{t.swap.copUnknown}</span>
                  )}
                </div>
              )}
            </div>

            {direction === 1 && (
              <div>
                <label className="font-mono-tech mb-1 block text-[11px] text-white/50">
                  {t.swap.beneficiary}
                </label>
                <input
                  type="text"
                  value={beneficiary}
                  onChange={(e) => setBeneficiary(e.target.value)}
                  placeholder="0x..."
                  className="font-mono-tech w-full rounded-xl border border-white/12 bg-[#110E2E] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#F2B705]"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMode("standard")}
                className={`font-mono-tech cursor-pointer rounded-xl border px-3 py-2 text-[11px] transition ${
                  payMode === "standard"
                    ? "border-[#F2B705] bg-[#F2B705]/20 text-white"
                    : "border-white/10 bg-[#110E2E] text-white/60"
                }`}
              >
                {t.swap.standard}
              </button>
              <button
                type="button"
                onClick={() => setPayMode("gasless")}
                className={`font-mono-tech cursor-pointer rounded-xl border px-3 py-2 text-[11px] transition ${
                  payMode === "gasless"
                    ? "border-[#F2B705] bg-[#F2B705]/20 text-white"
                    : "border-white/10 bg-[#110E2E] text-white/60"
                }`}
              >
                {t.swap.gasless}
              </button>
            </div>

            <div className="font-mono-tech flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#110E2E] px-4 py-2.5 text-[11px] text-white/75">
              <div className="flex items-center gap-1.5">
                <span>1 tUSD8 =</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  value={simRate}
                  onChange={(e) => setSimRate(e.target.value)}
                  className="w-16 rounded border border-white/15 bg-[#1A1645] px-1.5 py-0.5 text-right text-[11px] font-semibold text-white"
                />
                <span>Bs.</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span>TTL:</span>
                <select
                  value={ttlMinutes}
                  onChange={(e) => setTtlMinutes(Number(e.target.value))}
                  className="rounded border border-white/15 bg-[#1A1645] px-1.5 py-0.5 text-[11px] text-white"
                >
                  <option value={5}>5 min</option>
                  <option value={30}>30 min</option>
                  <option value={60}>60 min</option>
                </select>
              </div>
            </div>
          </div>
          {errorMsg && (
            <div className="break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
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
            disabled={submitting}
            onClick={() => void handleCreateOrder()}
            className="cobalt-btn font-mono-tech flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3.5 text-xs font-semibold disabled:opacity-50"
          >
            {submitting
              ? lang === "es"
                ? "Procesando…"
                : "Processing…"
              : direction === 0
                  ? t.swap.submitBtn
                  : t.swap.submitOnrampBtn}
          </button>

          {createdResult && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
              <div className="font-mono-tech font-semibold text-emerald-300">
                Order ID: {shortAddress(createdResult.orderId)}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  href={`/orders/${createdResult.orderId}`}
                  className="cobalt-btn font-mono-tech rounded-full px-3.5 py-1.5 text-[11px]"
                >
                  {lang === "es" ? "Ir a Sala Escrow →" : "Open Escrow Room →"}
                </Link>
                {createdResult.txHash && txExplorerUrl(network, createdResult.txHash) && (
                  <a
                    href={txExplorerUrl(network, createdResult.txHash)!}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-tech inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 text-[11px] text-white"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right visual panel: what happens to the money, drawn instead of explained */}
        <div className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#1A1645] xl:col-span-5">
          <AguayoBand height={16} id="ramp-band" />
          {/* Money flow: what you lock on the left, what the other side gets on the right */}
          <div
            className={`flex items-center justify-center gap-3 px-6 py-10 ${direction === 0 ? "flex-row" : "flex-row-reverse"}`}
            aria-hidden
          >
            <div className="shrink-0">
              <Tusd8Coin size={96} />
            </div>
            <svg width="56" height="24" viewBox="0 0 56 24" className="shrink-0 text-[#FFD25E]">
              <path
                d="M2 12 H48 M40 4 L50 12 L40 20"
                stroke="currentColor"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
                strokeDasharray="5 5"
                transform={direction === 0 ? "" : "rotate(180 28 12)"}
              />
            </svg>
            <div className="min-w-0 max-w-[190px] shrink rotate-[4deg]">
              <BsNote
                className="h-auto w-full"
                width={190}
                amount={quote.bobCents ? (Number(quote.bobCents) / 100).toFixed(2).replace(".", ",") : "0,00"}
              />
            </div>
          </div>
          <ol className="mt-auto space-y-4 border-t border-white/10 p-6">
            {[
              { art: <VaultGlyph size={44} />, es: "Bloqueado en el contrato", en: "Locked in the contract", hint: `${ttlMinutes} min` },
              { art: <QrGlyph size={44} seed={11} />, es: `Pago en Bs por ${selectedRail.shortLabel}`, en: `Bs payment via ${selectedRail.shortLabel}`, hint: "Bs" },
              { art: <SplitGlyph size={44} />, es: "Liquida o vuelve al 100 %", en: "Settles, or returns 100%", hint: `${(feeBps / 100).toFixed(2)} %` },
            ].map((row, i) => (
              <li key={i} className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white">{row.art}</div>
                <span className="flex-1 text-sm text-white">{lang === "es" ? row.es : row.en}</span>
                <span className="tabular text-xs text-white/50">{row.hint}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
