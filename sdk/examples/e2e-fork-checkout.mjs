#!/usr/bin/env node
/**
 * Full end-to-end Merchant SDK + Gasless EIP-3009 Settlement test on Aevum Fork (Chain 440050).
 *
 * Prerequisites:
 *   1. Fork running on http://127.0.0.1:8555 (`make fork`) with QoriPayEscrow deployed
 *   2. Next.js app running on http://localhost:3000 (`cd web && pnpm dev`)
 *   3. Buyer wallet funded on fork:
 *        make deal TO=0x70997970C51812dc3A010C7d01b50e0d17dc79C8 AMOUNT=100
 */

import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../web/package.json", import.meta.url));
const { createPublicClient, defineChain, http, parseAbi, parseSignature } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");

const BASE_URL = process.env.QORIPAY_URL || "http://localhost:3000";
const FORK_RPC = process.env.FORK_RPC || "http://127.0.0.1:8555";
const API_KEY = process.env.QORIPAY_API_KEY || "qp_test_demo_2026";
const TUSD8_ADDRESS = "0x456569838f1d43009A91ebA4263147Afd7233483";

// Anvil test accounts (#1 buyer, #2 merchant — distinct from #0 relayer)
const BUYER_PRIVATE_KEY =
  process.env.BUYER_PRIVATE_KEY ||
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const MERCHANT_ADDRESS =
  process.env.MERCHANT_ADDRESS || "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

function resolveEscrowAddress() {
  if (process.env.ESCROW_ADDRESS) return process.env.ESCROW_ADDRESS;
  const envLocalPath = new URL("../../web/.env.local", import.meta.url);
  if (existsSync(envLocalPath)) {
    const content = readFileSync(envLocalPath, "utf8");
    const match = content.match(/^NEXT_PUBLIC_ESCROW_FORK=(0x[0-9a-fA-F]{40})/m);
    if (match) return match[1];
  }
  return "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9";
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function main() {
  const escrowAddress = resolveEscrowAddress();
  const buyer = privateKeyToAccount(BUYER_PRIVATE_KEY);

  const aevumFork = defineChain({
    id: 440050,
    name: "Aevum Fork (Local)",
    nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
    rpcUrls: { default: { http: [FORK_RPC] } },
    testnet: true,
  });

  const publicClient = createPublicClient({
    chain: aevumFork,
    transport: http(FORK_RPC, { timeout: 15_000 }),
  });

  const escrowAbi = parseAbi([
    "function instantAuthorizationNonce(bytes32 orderId, address merchant, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, string memo) view returns (bytes32)",
    "function computeFee(uint256 amount) view returns (uint256)",
  ]);
  const erc20Abi = parseAbi([
    "function balanceOf(address account) view returns (uint256)",
  ]);

  console.log("0) Escrow on Fork:", escrowAddress);
  console.log("   Buyer:", buyer.address, "| Merchant:", MERCHANT_ADDRESS);

  console.log("1) Merchant backend creates payment via POST /api/v1/orders (Bs 69.60)...");
  const orderRes = await fetch(`${BASE_URL}/api/v1/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
    body: JSON.stringify({
      rail: "QR_SIMPLE",
      amount: 69.6,
      amountType: "BOB",
      mode: "instant",
      merchant: MERCHANT_ADDRESS,
      memo: "E2E Fork Merchant Order",
    }),
  });
  const created = await orderRes.json();
  assert(orderRes.ok && created.ok && created.order, `Order creation failed: ${created.error}`);
  const { order } = created;
  console.log("   orderId:", order.orderId, "| amount:", order.tusd8Amount, "tUSD8");

  console.log("2) Confirming initial on-chain status is UNPAID...");
  const preRes = await fetch(`${BASE_URL}/api/v1/payments/${order.orderId}?network=fork`);
  const preStatus = await preRes.json();
  assert(preRes.ok && preStatus.ok && preStatus.paid === false && preStatus.status === "UNPAID",
    `Expected UNPAID before relay, got ${JSON.stringify(preStatus)}`);

  const grossRaw = BigInt(order.tusd8Raw);
  const buyerBal = await publicClient.readContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [buyer.address],
  });
  assert(
    buyerBal >= grossRaw,
    `Buyer has insufficient fork tUSD8 (${buyerBal}). Run: make deal TO=${buyer.address} AMOUNT=100`
  );

  const merchantBefore = await publicClient.readContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [MERCHANT_ADDRESS],
  });

  console.log("3) Buyer signs EIP-3009 ReceiveWithAuthorization off-chain (0 gas from buyer)...");
  const signedMemo = (order.memo || "QoriPay API Checkout").slice(0, 96);
  const [nonce, feeRaw, latestBlock] = await Promise.all([
    publicClient.readContract({
      address: escrowAddress,
      abi: escrowAbi,
      functionName: "instantAuthorizationNonce",
      // Nonce binds the buyer's signature to merchant, amount, currency and memo (anti-redirect).
      args: [order.orderId, MERCHANT_ADDRESS, grossRaw, "0x424f42", BigInt(order.bobCents), signedMemo],
    }),
    publicClient.readContract({
      address: escrowAddress,
      abi: escrowAbi,
      functionName: "computeFee",
      args: [grossRaw],
    }),
    publicClient.getBlock(),
  ]);

  const validAfter = latestBlock.timestamp - 60n;
  const validBefore = latestBlock.timestamp + 1800n;

  const sigHex = await buyer.signTypedData({
    domain: {
      name: "tUSD8",
      version: "2",
      chainId: 440050,
      verifyingContract: TUSD8_ADDRESS,
    },
    types: {
      ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "ReceiveWithAuthorization",
    message: {
      from: buyer.address,
      to: escrowAddress,
      value: grossRaw,
      validAfter,
      validBefore,
      nonce,
    },
  });

  const parsed = parseSignature(sigHex);
  const v = Number(parsed.v ?? (parsed.yParity === 1 ? 28 : 27));

  console.log("4) Submitting signed authorization to POST /api/relay...");
  const relayRes = await fetch(`${BASE_URL}/api/relay`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      network: "fork",
      action: "instantCheckout",
      orderId: order.orderId,
      from: buyer.address,
      merchant: MERCHANT_ADDRESS,
      amount: grossRaw.toString(),
      fiatCurrency: "BOB",
      fiatAmountCents: String(order.bobCents),
      memo: signedMemo,
      validAfter: validAfter.toString(),
      validBefore: validBefore.toString(),
      v,
      r: parsed.r,
      s: parsed.s,
    }),
  });
  const relay = await relayRes.json();
  assert(relayRes.ok && relay.ok && relay.txHash, `Relay failed: ${relay.error}`);
  console.log("   Relayed txHash:", relay.txHash);

  console.log("5) Verifying settled status via GET /api/v1/payments/[id]?network=fork...");
  const postRes = await fetch(`${BASE_URL}/api/v1/payments/${order.orderId}?network=fork`);
  const postStatus = await postRes.json();
  assert(
    postRes.ok &&
      postStatus.ok &&
      postStatus.paid === true &&
      postStatus.status === "COMPLETED" &&
      postStatus.type === "instant",
    `Expected COMPLETED instant payment, got ${JSON.stringify(postStatus)}`
  );
  assert(postStatus.payment.currency === "BOB", `Expected currency BOB, got ${postStatus.payment.currency}`);

  const merchantAfter = await publicClient.readContract({
    address: TUSD8_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [MERCHANT_ADDRESS],
  });
  const expectedNet = grossRaw - feeRaw;
  assert(
    merchantAfter - merchantBefore === expectedNet,
    `Expected merchant delta ${expectedNet}, got ${merchantAfter - merchantBefore}`
  );

  console.log(
    "PASS: Merchant checkout settled on-chain!",
    "Gross:",
    postStatus.payment.grossTusd8,
    "tUSD8 | Fee:",
    postStatus.payment.feeTusd8,
    "tUSD8 | Merchant net delta:",
    expectedNet.toString(),
    "raw units"
  );
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
