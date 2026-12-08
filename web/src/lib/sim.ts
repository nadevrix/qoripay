/**
 * Local simulation of QoriPayEscrow for the hosted demo (no contract on chain 44005 yet).
 *
 * Every rule mirrors the Solidity contract in the same order, so the demo blocks exactly what the
 * chain would block. State lives in localStorage under `qoripay_*` keys. Amounts are raw tUSD8
 * units (6 decimals) serialised as strings, like the on-chain values.
 */

import { DEFAULT_FEE_BPS } from "./rates";

export const SIM_OWNER = "0xDemo000000000000000000000000000000000001";
export const MANDATE_WINDOW_SECONDS = 24 * 60 * 60;

const PAYMENT_PREFIX = "qoripay_payment_";
const MANDATE_PREFIX = "qoripay_mandate_";
const ORDER_PREFIX = "qoripay_order_";

export const nowSec = () => Math.floor(Date.now() / 1000);
export const simId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const feeOf = (amount: bigint, feeBps = DEFAULT_FEE_BPS) => (amount * BigInt(feeBps)) / 10_000n;

function readAll<T>(prefix: string): T[] {
  if (typeof window === "undefined") return [];
  const out: T[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      out.push(JSON.parse(localStorage.getItem(key) || "null") as T);
    } catch {
      // ignore malformed entries
    }
  }
  return out.filter(Boolean);
}

// ---------------------------------------------------------------------------
// Instant checkout payments
// ---------------------------------------------------------------------------

export interface SimPayment {
  id: string;
  merchant: string;
  merchantLabel?: string;
  payer: string;
  amountRaw: string;
  feeRaw: string;
  fiatCents: number;
  memo: string;
  paidAt: number;
  source: "checkout" | "agent";
}

export function recordPayment(p: SimPayment) {
  localStorage.setItem(PAYMENT_PREFIX + p.id, JSON.stringify(p));
}

export function listPayments(): SimPayment[] {
  return readAll<SimPayment>(PAYMENT_PREFIX).sort((a, b) => b.paidAt - a.paidAt);
}

// ---------------------------------------------------------------------------
// Agent spending mandates (mirrors createMandate / agentPay / revokeMandate)
// ---------------------------------------------------------------------------

export interface SimPayee {
  address: string;
  label: string;
}

export interface SimAttempt {
  id: string;
  payee: string;
  payeeLabel: string;
  amountRaw: string;
  feeRaw: string;
  memo: string;
  at: number;
  ok: boolean;
  reason?: BlockReason;
}

export interface SimMandate {
  id: string;
  owner: string;
  agent: string;
  agentLabel: string;
  maxPerPaymentRaw: string;
  dailyLimitRaw: string;
  depositRaw: string;
  balanceRaw: string;
  spentInWindowRaw: string;
  totalSpentRaw: string;
  windowStart: number;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
  payees: SimPayee[];
  attempts: SimAttempt[];
}

/** Same names as the contract's custom errors, so live and simulated rejections read identically. */
export type BlockReason =
  | "MandateInactive"
  | "PayeeNotAllowed"
  | "ExceedsPerPaymentLimit"
  | "ExceedsDailyLimit"
  | "InsufficientMandateBalance"
  | "ContractPaused"
  | "NotMandateAgent"
  | "ZeroAmount";

export function saveMandate(m: SimMandate) {
  localStorage.setItem(MANDATE_PREFIX + m.id, JSON.stringify(m));
}

export function listMandates(): SimMandate[] {
  return readAll<SimMandate>(MANDATE_PREFIX).sort((a, b) => b.createdAt - a.createdAt);
}

export function mandateStatus(m: SimMandate, at = nowSec()): "active" | "revoked" | "expired" {
  if (m.revoked) return "revoked";
  if (at > m.expiresAt) return "expired";
  return "active";
}

/** Spent amount in the current rolling window, after applying the contract's lazy reset. */
export function spentNow(m: SimMandate, at = nowSec()): bigint {
  return at >= m.windowStart + MANDATE_WINDOW_SECONDS ? 0n : BigInt(m.spentInWindowRaw);
}

/** Mirrors `mandateSpendableNow`. */
export function spendableNow(m: SimMandate, at = nowSec()): bigint {
  if (mandateStatus(m, at) !== "active") return 0n;
  const windowLeft = BigInt(m.dailyLimitRaw) - spentNow(m, at);
  const balance = BigInt(m.balanceRaw);
  return windowLeft < balance ? windowLeft : balance;
}

export interface CreateMandateInput {
  owner: string;
  agent: string;
  agentLabel: string;
  maxPerPaymentRaw: bigint;
  dailyLimitRaw: bigint;
  depositRaw: bigint;
  ttlSeconds: number;
  payees: SimPayee[];
}

/** Mirrors the contract's parameter checks. Returns an error key or the new mandate. */
export function createMandate(input: CreateMandateInput): { ok: true; mandate: SimMandate } | { ok: false; error: "invalid" | "ttl" } {
  if (
    !input.agent ||
    input.agent.toLowerCase() === input.owner.toLowerCase() ||
    input.maxPerPaymentRaw <= 0n ||
    input.dailyLimitRaw < input.maxPerPaymentRaw ||
    input.payees.length === 0 ||
    input.payees.length > 10
  ) {
    return { ok: false, error: "invalid" };
  }
  if (input.ttlSeconds < 300 || input.ttlSeconds > 30 * 24 * 3600) return { ok: false, error: "ttl" };

  const at = nowSec();
  const mandate: SimMandate = {
    id: simId("mandate"),
    owner: input.owner,
    agent: input.agent,
    agentLabel: input.agentLabel,
    maxPerPaymentRaw: input.maxPerPaymentRaw.toString(),
    dailyLimitRaw: input.dailyLimitRaw.toString(),
    depositRaw: input.depositRaw.toString(),
    balanceRaw: input.depositRaw.toString(),
    spentInWindowRaw: "0",
    totalSpentRaw: "0",
    windowStart: at,
    createdAt: at,
    expiresAt: at + input.ttlSeconds,
    revoked: false,
    payees: input.payees,
    attempts: [],
  };
  saveMandate(mandate);
  return { ok: true, mandate };
}

/** Mirrors `agentPay`: same checks, same order, same lazy window reset. Blocked attempts are logged too. */
export function agentPay(
  m: SimMandate,
  payee: SimPayee,
  amountRaw: bigint,
  memo: string
): { mandate: SimMandate; attempt: SimAttempt } {
  const at = nowSec();
  const next: SimMandate = { ...m, attempts: [...m.attempts] };
  const attempt: SimAttempt = {
    id: simId("pay"),
    payee: payee.address,
    payeeLabel: payee.label,
    amountRaw: amountRaw.toString(),
    feeRaw: "0",
    memo,
    at,
    ok: false,
  };

  const allowed = m.payees.some((p) => p.address.toLowerCase() === payee.address.toLowerCase());
  let spent = BigInt(m.spentInWindowRaw);
  let windowStart = m.windowStart;
  if (at >= windowStart + MANDATE_WINDOW_SECONDS) {
    windowStart = at;
    spent = 0n;
  }
  const remaining = BigInt(m.dailyLimitRaw) - spent;

  if (amountRaw <= 0n) attempt.reason = "ZeroAmount";
  else if (mandateStatus(m, at) !== "active") attempt.reason = "MandateInactive";
  else if (!allowed) attempt.reason = "PayeeNotAllowed";
  else if (amountRaw > BigInt(m.maxPerPaymentRaw)) attempt.reason = "ExceedsPerPaymentLimit";
  else if (amountRaw > remaining) attempt.reason = "ExceedsDailyLimit";
  else if (amountRaw > BigInt(m.balanceRaw)) attempt.reason = "InsufficientMandateBalance";

  if (!attempt.reason) {
    const fee = feeOf(amountRaw);
    attempt.ok = true;
    attempt.feeRaw = fee.toString();
    next.windowStart = windowStart;
    next.spentInWindowRaw = (spent + amountRaw).toString();
    next.balanceRaw = (BigInt(m.balanceRaw) - amountRaw).toString();
    next.totalSpentRaw = (BigInt(m.totalSpentRaw) + amountRaw).toString();
    recordPayment({
      id: attempt.id,
      merchant: payee.address,
      merchantLabel: payee.label,
      payer: m.owner,
      amountRaw: amountRaw.toString(),
      feeRaw: fee.toString(),
      fiatCents: 0,
      memo,
      paidAt: at,
      source: "agent",
    });
  }

  next.attempts.unshift(attempt);
  next.attempts = next.attempts.slice(0, 25);
  saveMandate(next);
  return { mandate: next, attempt };
}

/** Mirrors `revokeMandate`: refunds the unspent balance and stops the agent immediately. */
export function revokeMandate(m: SimMandate): { mandate: SimMandate; refundedRaw: bigint } {
  const refunded = BigInt(m.balanceRaw);
  const next = { ...m, revoked: true, balanceRaw: "0" };
  saveMandate(next);
  return { mandate: next, refundedRaw: refunded };
}

// ---------------------------------------------------------------------------
// Dashboard aggregates across simulated orders, checkouts and agent payments
// ---------------------------------------------------------------------------

interface StoredOrder {
  orderId: string;
  status: number;
  amountRaw: string;
  feeRaw: string;
  fiatCents: number;
  paymentRail: string;
  createdAt: number;
}

export interface SimActivity {
  kind: "OrderSettled" | "OrderRefunded" | "InstantPaid" | "AgentPaid";
  id: string;
  amountRaw: bigint;
  label: string;
  at: number;
}

export function simStats() {
  const orders = readAll<StoredOrder>(ORDER_PREFIX);
  const payments = listPayments();
  let volume = 0n;
  let fees = 0n;
  let refunds = 0n;
  const activity: SimActivity[] = [];

  for (const o of orders) {
    if (o.status === 3) {
      volume += BigInt(o.amountRaw);
      fees += BigInt(o.feeRaw);
      activity.push({ kind: "OrderSettled", id: o.orderId, amountRaw: BigInt(o.amountRaw), label: o.paymentRail, at: o.createdAt });
    } else if (o.status === 4) {
      refunds += 1n;
      activity.push({ kind: "OrderRefunded", id: o.orderId, amountRaw: BigInt(o.amountRaw), label: o.paymentRail, at: o.createdAt });
    }
  }
  for (const p of payments) {
    volume += BigInt(p.amountRaw);
    fees += BigInt(p.feeRaw);
    activity.push({
      kind: p.source === "agent" ? "AgentPaid" : "InstantPaid",
      id: p.id,
      amountRaw: BigInt(p.amountRaw),
      label: p.merchantLabel || p.memo,
      at: p.paidAt,
    });
  }

  return {
    volume,
    fees,
    orders: BigInt(orders.length),
    refunds,
    instant: BigInt(payments.length),
    activity: activity.sort((a, b) => b.at - a.at).slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// Confirmation-of-payee registry (mirrors registerMerchant / setMerchantVerified)
// ---------------------------------------------------------------------------

export interface SimMerchant {
  name: string;
  rails: string;
  verified: boolean;
}

const MERCHANT_PREFIX = "qoripay_merchant_";

/** Merchants verified by the operator, like `setMerchantVerified` on-chain. */
const VERIFIED_MERCHANTS: Record<string, SimMerchant> = {
  "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266": { name: "Café Illimani", rails: "QR Simple, ACH", verified: true },
  "0x6800a3a91e0c9a64a5f902e3f894a571b62f0380": { name: "Café Illimani", rails: "QR Simple, ACH", verified: true },
};

export function getMerchant(address: string): SimMerchant | null {
  const key = address.toLowerCase();
  if (typeof window !== "undefined") {
    const raw = localStorage.getItem(MERCHANT_PREFIX + key);
    if (raw) {
      try {
        const stored = JSON.parse(raw) as SimMerchant;
        return { ...stored, verified: stored.verified || Boolean(VERIFIED_MERCHANTS[key]) };
      } catch {
        // fall through to the verified list
      }
    }
  }
  return VERIFIED_MERCHANTS[key] ?? null;
}

/** Self-registration: visible to payers immediately, verified only by the operator. */
export function registerMerchant(address: string, name: string, rails: string): SimMerchant {
  const merchant: SimMerchant = { name, rails, verified: Boolean(VERIFIED_MERCHANTS[address.toLowerCase()]) };
  localStorage.setItem(MERCHANT_PREFIX + address.toLowerCase(), JSON.stringify(merchant));
  return merchant;
}
