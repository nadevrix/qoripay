import { createHmac, timingSafeEqual } from "node:crypto";

export type BoliviaRailId = "QR_SIMPLE" | "ACH_BANK" | "MOBILE_WALLET";

export interface QoriPayConfig {
  /** Base URL of your deployed QoriPay instance (e.g. https://your-app.vercel.app or http://localhost:3000) */
  baseUrl: string;
  /** Merchant API key (`qp_test_...`) */
  apiKey: string;
  /** Optional webhook signing secret to verify incoming HMAC headers */
  webhookSecret?: string;
}

export interface CreatePaymentInput {
  /** Price in Bolivianos (`BOB`) or `tUSD8` */
  amount: number;
  amountType?: "BOB" | "TUSD8";
  rail?: BoliviaRailId;
  mode?: "instant" | "escrow";
  merchant: string;
  memo?: string;
  rate?: number;
}

export interface CreatedPaymentOrder {
  orderId: string;
  mode: "instant" | "escrow";
  currency: "BOB";
  tusd8Amount: string;
  tusd8Raw: string;
  feeTusd8: string;
  netTusd8: string;
  bobAmount: string;
  bobCents: number;
  merchant: string;
  expiresAt: number;
  checkoutPath: string;
  checkoutUrl: string;
}

export interface PaymentStatusResponse {
  ok: boolean;
  paid: boolean;
  status: "UNPAID" | "LOCKED" | "PROOF_SUBMITTED" | "COMPLETED" | "REFUNDED";
  type?: "instant" | "escrow";
  network: string;
  payment?: Record<string, unknown>;
  order?: Record<string, unknown>;
}

/**
 * Zero-dependency TypeScript / Node.js SDK for integrating QoriPay Bolivia tUSD8 checkout.
 */
export class QoriPayClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly webhookSecret?: string;

  constructor(config: QoriPayConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.webhookSecret = config.webhookSecret;
  }

  /** Fetch live simulated Bolivia reference FX rates and on-chain protocol fee (`feeBps`). */
  async getRates(params?: { amount?: number; side?: "TUSD8" | "BOB"; network?: "aevum" | "fork" }) {
    const query = new URLSearchParams();
    if (params?.amount) query.set("amount", String(params.amount));
    if (params?.side) query.set("side", params.side);
    if (params?.network) query.set("network", params.network);

    const res = await fetch(`${this.baseUrl}/api/v1/rates?${query.toString()}`);
    if (!res.ok) throw new Error(`QoriPay getRates failed (${res.status})`);
    return res.json();
  }

  /** Create a hosted tUSD8 checkout session priced in Bs (BOB) or tUSD8. */
  async createPayment(input: CreatePaymentInput): Promise<CreatedPaymentOrder> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
      },
      body: JSON.stringify(input),
    });

    const data = (await res.json()) as {
      ok: boolean;
      order?: Omit<CreatedPaymentOrder, "checkoutUrl">;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.order) {
      throw new Error(data.error || `QoriPay createPayment failed (${res.status})`);
    }

    return {
      ...data.order,
      checkoutUrl: `${this.baseUrl}${data.order.checkoutPath}`,
    };
  }

  /** Query canonical settlement status directly against QDay Aevum on-chain state. */
  async getPaymentStatus(
    orderId: string,
    network: "aevum" | "fork" | "local" = "aevum"
  ): Promise<PaymentStatusResponse> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${encodeURIComponent(orderId)}?network=${network}`
    );
    const data = (await res.json()) as PaymentStatusResponse & { error?: string };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `QoriPay status check failed (${res.status})`);
    }
    return data;
  }

  /** Verify Stripe-style HMAC webhook signature (`t=<unix>,v1=<hex>`). */
  /**
   * Verifies `t=<unix>,v1=<hex>` where v1 = HMAC-SHA256(secret, `${t}.${rawBody}`).
   * Rejects signatures older or newer than `toleranceSeconds` (default 300) to block replays.
   */
  verifyWebhookSignature(rawBody: string, signatureHeader: string, toleranceSeconds = 300): boolean {
    if (!this.webhookSecret) {
      throw new Error("webhookSecret is required to verify webhook signatures.");
    }
    const parts = Object.fromEntries(
      signatureHeader.split(",").map((kv) => kv.trim().split("=", 2) as [string, string])
    );
    const t = Number(parts.t);
    if (!parts.v1 || !Number.isInteger(t)) return false;
    if (Math.abs(Math.floor(Date.now() / 1000) - t) > toleranceSeconds) return false;

    const expected = createHmac("sha256", this.webhookSecret).update(`${t}.${rawBody}`).digest("hex");
    const a = Buffer.from(parts.v1, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  }

}
