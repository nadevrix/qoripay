# QoriPay Merchant SDKs (TypeScript & PHP)

Zero-dependency client SDKs so any web store, SaaS, or ERP (Node.js/TypeScript or PHP/Laravel) can accept **tUSD8** on **QDay Aevum** while pricing invoices in **Bolivianos (`BOB` / `Bs.`)**.

## 1. TypeScript / Node.js (`sdk/typescript/index.ts`)

```ts
import { QoriPayClient } from "./typescript";

const qoripay = new QoriPayClient({
  baseUrl: "https://qoripay-ten.vercel.app", // or http://localhost:3000
  apiKey: "qp_test_demo_2026",
  webhookSecret: "whsec_demo_qoripay",
});

// 1) Create hosted checkout priced in Bs (BOB)
const order = await qoripay.createPayment({
  amount: 139.2,
  amountType: "BOB",
  rail: "QR_SIMPLE",
  merchant: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  memo: "Invoice #1042",
});

console.log("Redirect customer to:", order.checkoutUrl);

// 2) Verify settlement directly against Aevum Testnet (Chain 44005)
const status = await qoripay.getPaymentStatus(order.orderId, "aevum");
console.log("Paid on-chain:", status.paid, status.status);
```

## 2. PHP / Laravel (`sdk/php/QoriPayClient.php`)

```php
<?php
require_once __DIR__ . '/php/QoriPayClient.php';

$qoripay = new \QoriPay\QoriPayClient(
    'http://localhost:3000',
    'qp_test_demo_2026',
    'whsec_demo_qoripay'
);

$order = $qoripay->createPayment([
    'amount'   => 139.20,
    'rail'     => 'QR_SIMPLE',
    'merchant' => '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    'memo'     => 'Pedido Laravel #1042',
]);

// Redirect customer to: $order['checkoutUrl']
// Verify on-chain settlement:
$status = $qoripay->getPaymentStatus($order['orderId'], 'aevum');
```

## 3. Webhook signatures

Every webhook carries a `QoriPay-Signature` style header:

```
t=1796740000,v1=<hex HMAC-SHA256(secret, "<t>.<raw JSON body>")>
```

- The timestamp is **inside** the HMAC, so it cannot be swapped.
- Both SDKs reject signatures whose `t` is more than **300 seconds** away from the receiver's clock (configurable), which blocks replays.
- Always verify against the **raw** request body, before JSON parsing.

```ts
// Next.js route handler
const raw = await req.text();
if (!qoripay.verifyWebhookSignature(raw, req.headers.get("qoripay-signature") ?? "")) {
  return new Response("invalid signature", { status: 400 });
}
```

```php
$raw = file_get_contents('php://input');
if (!$qoripay->verifyWebhookSignature($raw, $_SERVER['HTTP_QORIPAY_SIGNATURE'] ?? '')) {
    http_response_code(400);
    exit;
}
```

> `POST /api/v1/orders` only returns a signed **`payment_intent.created`** preview (`status: "requires_payment"`). A payment is final only when `getPaymentStatus()` reports `COMPLETED` on-chain; never fulfil an order from the creation response.

## 4. Run the SDK & E2E Verification Scripts

```bash
# Quote + HMAC + status smoke check
node sdk/examples/test-sdk.mjs

# Full EIP-3009 gasless checkout + /api/relay + on-chain settlement on Fork (440050)
make deal TO=0x70997970C51812dc3A010C7d01b50e0d17dc79C8 AMOUNT=100
node sdk/examples/e2e-fork-checkout.mjs
```
