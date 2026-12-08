export type BoliviaRailId = "QR_SIMPLE" | "ACH_BANK" | "MOBILE_WALLET";

export interface BoliviaRail {
  id: BoliviaRailId;
  code: "BOB";
  labelEs: string;
  labelEn: string;
  shortLabel: string;
  bankHintEs: string;
  bankHintEn: string;
  sampleAccountLabel: string;
  sampleAccountValue: string;
}

export const BOLIVIA_CURRENCY = "BOB" as const;
export const BOLIVIA_SYMBOL = "Bs." as const;
export const DEFAULT_BOB_RATE = 6.96; // Simulated reference rate: Bs per 1.00 tUSD8
export const DEFAULT_FEE_BPS = 50; // 0.50%

/**
 * Simulated Bolivian payment rails for Aevum Testnet demonstration.
 * On-chain escrow, fees, and refunds execute on QDay Aevum (Chain 44005);
 * local BOB bank transfers are simulated via payment references.
 */
export const BOLIVIA_RAILS: Record<BoliviaRailId, BoliviaRail> = {
  QR_SIMPLE: {
    id: "QR_SIMPLE",
    code: "BOB",
    labelEs: "QR Simple Interbancario (Simulado)",
    labelEn: "Bolivia QR Simple (Simulated)",
    shortLabel: "QR Simple",
    bankHintEs: "Compatible con BNB, BCP, Unión, BMSC y Bisa",
    bankHintEn: "Simulated interbank QR (BNB, BCP, Unión, BMSC)",
    sampleAccountLabel: "QR Simple Bolivia · Cámara ACH (Simulado)",
    sampleAccountValue: "QR-BO-SIMPLE · QoriPay Demo SRL · NIT 1029384021",
  },
  ACH_BANK: {
    id: "ACH_BANK",
    code: "BOB",
    labelEs: "Transferencia ACH Bancaria (Simulado)",
    labelEn: "Bolivia Bank ACH (Simulated)",
    shortLabel: "ACH Bancario",
    bankHintEs: "Cuenta bancaria nacional en Bolivianos (Bs)",
    bankHintEn: "Local Bolivian bank account in BOB (Bs)",
    sampleAccountLabel: "Cuenta Corriente Bs · Banco Demo Bolivia",
    sampleAccountValue: "Cuenta Bs 1000-04928172 · Titular: QoriPay Demo Desk",
  },
  MOBILE_WALLET: {
    id: "MOBILE_WALLET",
    code: "BOB",
    labelEs: "Billetera Móvil Bolivia (Simulado)",
    labelEn: "Bolivia Mobile Wallet (Simulated)",
    shortLabel: "Billetera Móvil",
    bankHintEs: "Pago móvil local en Bolivianos",
    bankHintEn: "Simulated local mobile wallet in Bs",
    sampleAccountLabel: "Billetera Móvil Bolivia (Simulada)",
    sampleAccountValue: "Celular +591 700-12345 · Ref Bolivia",
  },
};

export function quoteTusd8ToBob(
  tusd8Amount: number,
  ratePerUsd = DEFAULT_BOB_RATE,
  feeBps = DEFAULT_FEE_BPS
) {
  const safeAmount = Number.isFinite(tusd8Amount) && tusd8Amount > 0 ? tusd8Amount : 0;
  const safeRate = Number.isFinite(ratePerUsd) && ratePerUsd > 0 ? ratePerUsd : DEFAULT_BOB_RATE;
  const feeTusd8 = (safeAmount * feeBps) / 10_000;
  const netTusd8 = Math.max(0, safeAmount - feeTusd8);
  const bobAmount = netTusd8 * safeRate;
  return {
    currency: BOLIVIA_CURRENCY,
    symbol: BOLIVIA_SYMBOL,
    grossTusd8: safeAmount,
    feeTusd8,
    netTusd8,
    bobAmount,
    bobCents: Math.round(bobAmount * 100),
    rate: safeRate,
  };
}

export function quoteBobToTusd8(
  bobAmount: number,
  ratePerUsd = DEFAULT_BOB_RATE,
  feeBps = DEFAULT_FEE_BPS
) {
  const safeBob = Number.isFinite(bobAmount) && bobAmount > 0 ? bobAmount : 0;
  const safeRate = Number.isFinite(ratePerUsd) && ratePerUsd > 0 ? ratePerUsd : DEFAULT_BOB_RATE;
  const grossTusd8 = safeBob / safeRate;
  const feeTusd8 = (grossTusd8 * feeBps) / 10_000;
  const netTusd8 = Math.max(0, grossTusd8 - feeTusd8);
  return {
    currency: BOLIVIA_CURRENCY,
    symbol: BOLIVIA_SYMBOL,
    grossTusd8,
    feeTusd8,
    netTusd8,
    bobAmount: safeBob,
    bobCents: Math.round(safeBob * 100),
    rate: safeRate,
  };
}

export function tusd8FloatToRaw(amount: number): bigint {
  const scaled = Math.round(amount * 1_000_000);
  return BigInt(Math.max(0, scaled));
}

export function formatBobCents(cents: bigint | number): string {
  const num = typeof cents === "bigint" ? Number(cents) / 100 : cents / 100;
  return `${BOLIVIA_SYMBOL} ${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
