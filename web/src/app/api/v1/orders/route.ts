import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getEscrowAddress, getTokenAddress, ZERO_ADDRESS } from "@/lib/aevum";
import {
  BOLIVIA_CURRENCY,
  BOLIVIA_RAILS,
  DEFAULT_BOB_RATE,
  DEFAULT_FEE_BPS,
  quoteBobToTusd8,
  quoteTusd8ToBob,
  tusd8FloatToRaw,
  type BoliviaRailId,
} from "@/lib/rates";

interface ApiOrderRecord {
  orderId: string;
  mode: "instant" | "escrow";
  direction: "TUSD8_TO_FIAT" | "FIAT_TO_TUSD8";
  currency: "BOB";
  railId: BoliviaRailId;
  paymentRail: string;
  tusd8Amount: string;
  tusd8Raw: string;
  feeTusd8: string;
  netTusd8: string;
  bobAmount: string;
  bobCents: number;
  rate: number;
  merchant: string;
  memo: string;
  expiresAt: number;
  checkoutPath: string;
  webhookPreview: {
    event: string;
    signatureHeader: string;
    payload: Record<string, unknown>;
  };
  createdAt: string;
}

const RECENT_ORDERS: ApiOrderRecord[] = [];

/**
 * Signs `${t}.${body}` so the timestamp is covered by the HMAC; receivers must reject stale `t`
 * (the SDKs use a 5-minute tolerance) to stop replays.
 */
function signWebhookPayload(payload: unknown): string {
  const secret = process.env.QORIPAY_WEBHOOK_SECRET || "whsec_demo_qoripay";
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${JSON.stringify(payload)}`).digest("hex");
  return `t=${t},v1=${sig}`;
}

/** Requires `x-api-key` and compares it in constant time. Returns an error response, or null when authorized. */
function requireApiKey(request: NextRequest): NextResponse | null {
  const expected = Buffer.from(process.env.QORIPAY_API_KEY || "qp_test_demo_2026");
  const provided = Buffer.from(request.headers.get("x-api-key") || "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json(
      { ok: false, error: "Missing or invalid x-api-key header." },
      { status: 401 }
    );
  }
  return null;
}

export async function GET(request: NextRequest) {
  const unauthorized = requireApiKey(request);
  if (unauthorized) return unauthorized;

  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    const found = RECENT_ORDERS.find((o) => o.orderId.toLowerCase() === id.toLowerCase());
    if (!found) {
      return NextResponse.json({ ok: false, error: "Order quote not found in cache" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, order: found });
  }
  return NextResponse.json({
    ok: true,
    note: "Volatile sandbox quote cache. Canonical settlement state lives on Aevum Testnet (Chain 44005).",
    orders: RECENT_ORDERS.slice(0, 20),
  });
}

export async function POST(request: NextRequest) {
  const unauthorized = requireApiKey(request);
  if (unauthorized) return unauthorized;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const rawRail = String(body.rail ?? "QR_SIMPLE").toUpperCase();
  const railId: BoliviaRailId =
    rawRail === "ACH_BANK" || rawRail === "MOBILE_WALLET" ? rawRail : "QR_SIMPLE";

  const amount = Number(body.amount ?? 100);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return NextResponse.json({ ok: false, error: "amount must be between 0 and 1,000,000" }, { status: 400 });
  }

  const rate = Number(body.rate ?? DEFAULT_BOB_RATE);
  const amountType = String(body.amountType ?? "BOB").toUpperCase() === "TUSD8" ? "TUSD8" : "BOB";
  const mode = String(body.mode ?? "instant").toLowerCase() === "escrow" ? "escrow" : "instant";
  const direction =
    String(body.direction ?? "TUSD8_TO_FIAT").toUpperCase() === "FIAT_TO_TUSD8"
      ? "FIAT_TO_TUSD8"
      : "TUSD8_TO_FIAT";

  const quote =
    amountType === "BOB"
      ? quoteBobToTusd8(amount, rate, DEFAULT_FEE_BPS)
      : quoteTusd8ToBob(amount, rate, DEFAULT_FEE_BPS);

  const tusd8Raw = tusd8FloatToRaw(quote.grossTusd8);
  if (tusd8Raw <= 0n) {
    return NextResponse.json({ ok: false, error: "Converted tUSD8 amount is too small" }, { status: 400 });
  }

  const orderId = `0x${randomBytes(32).toString("hex")}`;
  const defaultMerchant =
    process.env.NEXT_PUBLIC_DEFAULT_MERCHANT &&
    process.env.NEXT_PUBLIC_DEFAULT_MERCHANT !== ZERO_ADDRESS
      ? process.env.NEXT_PUBLIC_DEFAULT_MERCHANT
      : "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

  const merchantRaw = String(body.merchant ?? defaultMerchant).trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(merchantRaw)) {
    return NextResponse.json({ ok: false, error: "Invalid merchant EVM address" }, { status: 400 });
  }

  const memo = String(body.memo ?? "QoriPay Bolivia Bs Checkout").slice(0, 96);
  const paymentRail = BOLIVIA_RAILS[railId].labelEn;
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;

  const query = new URLSearchParams({
    orderId,
    merchant: merchantRaw,
    amount: quote.grossTusd8.toFixed(6),
    fiatCents: String(quote.bobCents),
    memo,
  });

  const webhookPayload = {
    id: `evt_${randomBytes(8).toString("hex")}`,
    // Creation only ever produces a "created / requires_payment" event. Success events must be
    // emitted after settlement is observed on-chain (see GET /api/v1/payments/[id]), never here.
    type: mode === "instant" ? "payment_intent.created" : "escrow.order_created",
    status: "requires_payment",
    chainId: 44005,
    token: getTokenAddress("aevum"),
    escrowContract: getEscrowAddress("aevum"),
    data: {
      orderId,
      merchant: merchantRaw,
      currency: BOLIVIA_CURRENCY,
      bobCents: quote.bobCents,
      grossTusd8: quote.grossTusd8.toFixed(6),
      feeTusd8: quote.feeTusd8.toFixed(6),
      netTusd8: quote.netTusd8.toFixed(6),
      memo,
    },
  };

  const record: ApiOrderRecord = {
    orderId,
    mode,
    direction,
    currency: BOLIVIA_CURRENCY,
    railId,
    paymentRail,
    tusd8Amount: quote.grossTusd8.toFixed(6),
    tusd8Raw: tusd8Raw.toString(),
    feeTusd8: quote.feeTusd8.toFixed(6),
    netTusd8: quote.netTusd8.toFixed(6),
    bobAmount: quote.bobAmount.toFixed(2),
    bobCents: quote.bobCents,
    rate: quote.rate,
    merchant: merchantRaw,
    memo,
    expiresAt,
    checkoutPath: `/checkout?${query.toString()}`,
    webhookPreview: {
      event: webhookPayload.type,
      signatureHeader: signWebhookPayload(webhookPayload),
      payload: webhookPayload,
    },
    createdAt: new Date().toISOString(),
  };

  RECENT_ORDERS.unshift(record);
  if (RECENT_ORDERS.length > 50) RECENT_ORDERS.pop();

  return NextResponse.json(
    {
      ok: true,
      order: record,
      disclaimer:
        "Quote and a signed payment_intent.created preview, generated off-chain. Payment success must be confirmed on-chain via GET /api/v1/payments/{orderId} on QDay Aevum Testnet (44005).",
    },
    { status: 201 }
  );
}
