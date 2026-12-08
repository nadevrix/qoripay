#!/usr/bin/env node
import { createHmac } from "node:crypto";

const BASE_URL = process.env.QORIPAY_URL || "http://localhost:3000";
const API_KEY = process.env.QORIPAY_API_KEY || "qp_test_demo_2026";
const WEBHOOK_SECRET = process.env.QORIPAY_WEBHOOK_SECRET || "whsec_demo_qoripay";
const MERCHANT =
  process.env.MERCHANT_ADDRESS || "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

async function main() {
  console.log("1) Fetching live rates & contract fee from", BASE_URL);
  const ratesRes = await fetch(`${BASE_URL}/api/v1/rates?amount=139.2&side=BOB&network=fork`);
  const rates = await ratesRes.json();
  console.log("   Rate:", rates.referenceRatePerUsd, "Bs/tUSD8 | Fee BPS:", rates.feeBps);

  console.log("2) Creating merchant payment session (Bs 139.20 via QR_SIMPLE)...");
  const orderRes = await fetch(`${BASE_URL}/api/v1/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
    body: JSON.stringify({
      rail: "QR_SIMPLE",
      amount: 139.2,
      amountType: "BOB",
      mode: "instant",
      merchant: MERCHANT,
      memo: "SDK Demo Order #901",
    }),
  });
  const created = await orderRes.json();
  if (!created.ok) throw new Error(created.error || "Order creation failed");
  const { order } = created;
  console.log("   Order ID:", order.orderId);
  console.log("   Amount:", order.tusd8Amount, "tUSD8 (Net:", order.netTusd8, "| Fee:", order.feeTusd8, ")");
  console.log("   Checkout URL:", `${BASE_URL}${order.checkoutPath}`);

  console.log("3) Verifying webhook HMAC signature...");
  const header = order.webhookPreview.signatureHeader;
  const t = header.split(",").find((p) => p.startsWith("t="))?.slice(2);
  const v1 = header.split(",").find((p) => p.startsWith("v1="))?.slice(3);
  const expected = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${t}.${JSON.stringify(order.webhookPreview.payload)}`)
    .digest("hex");
  console.log("   Webhook HMAC valid:", v1 === expected);

  console.log("4) Querying on-chain settlement status on fork...");
  const statusRes = await fetch(`${BASE_URL}/api/v1/payments/${order.orderId}?network=fork`);
  const status = await statusRes.json();
  console.log("   On-chain status:", status.status, "| Paid:", status.paid);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
