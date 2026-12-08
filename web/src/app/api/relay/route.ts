import { NextRequest, NextResponse } from "next/server";
import { createWalletClient, http, isAddress, isHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  createNetworkClient,
  currencyToBytes3,
  escrowAbi,
  getChainConfig,
  getEscrowAddress,
  isConfiguredAddress,
  txExplorerUrl,
  type NetworkKey,
} from "@/lib/aevum";

// Public Anvil test private keys — strictly forbidden on real Aevum Testnet.
const ANVIL_PUBLIC_KEYS = new Set([
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
]);

interface RelayBody {
  network: NetworkKey;
  action: "createOrder" | "instantCheckout";
  orderId: Hex;
  from: Address;
  merchant: Address;
  beneficiary?: Address;
  direction?: 0 | 1;
  amount: string;
  fiatCurrency: string;
  fiatAmountCents: string;
  ttlSeconds?: number;
  paymentRail?: string;
  memo?: string;
  validAfter: string;
  validBefore: string;
  v: number;
  r: Hex;
  s: Hex;
}

export async function POST(request: NextRequest) {
  let body: RelayBody;
  try {
    body = (await request.json()) as RelayBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const network: NetworkKey =
    body.network === "fork" || body.network === "local" ? body.network : "aevum";

  const rawKey = process.env.RELAYER_PRIVATE_KEY?.trim();
  if (!rawKey) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Gasless relayer is disabled (RELAYER_PRIVATE_KEY not configured on server). Use Standard mode or configure RELAYER_PRIVATE_KEY in .env.local.",
      },
      { status: 503 }
    );
  }

  const normalizedKey = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`).toLowerCase() as Hex;
  if (network === "aevum" && ANVIL_PUBLIC_KEYS.has(normalizedKey)) {
    return NextResponse.json(
      { ok: false, error: "Refusing to use a public Anvil test key on real Aevum Testnet." },
      { status: 400 }
    );
  }

  const escrowAddress = getEscrowAddress(network);
  if (!isConfiguredAddress(escrowAddress)) {
    return NextResponse.json(
      { ok: false, error: `Escrow contract not configured for network '${network}'.` },
      { status: 400 }
    );
  }

  if (
    !isAddress(body.from) ||
    !isAddress(body.merchant) ||
    !isHex(body.orderId) ||
    !isHex(body.r) ||
    !isHex(body.s)
  ) {
    return NextResponse.json({ ok: false, error: "Invalid addresses or signature fields." }, { status: 400 });
  }

  const amount = BigInt(body.amount);
  const fiatAmountCents = BigInt(body.fiatAmountCents || "0");
  const validAfter = BigInt(body.validAfter);
  const validBefore = BigInt(body.validBefore);

  if (amount <= 0n || validBefore <= validAfter || validBefore - validAfter > 3600n) {
    return NextResponse.json(
      { ok: false, error: "Invalid amount or signature window (max 1 hour allowed)." },
      { status: 400 }
    );
  }

  try {
    const chain = getChainConfig(network);
    const publicClient = createNetworkClient(network);
    const account = privateKeyToAccount(normalizedKey);
    const walletClient = createWalletClient({
      account,
      chain,
      transport: http(chain.rpcUrls.default.http[0], { timeout: 20_000 }),
    });

    const fiatBytes3 = currencyToBytes3(body.fiatCurrency || "USD");

    if (body.action === "createOrder") {
      const beneficiary = body.beneficiary && isAddress(body.beneficiary) ? body.beneficiary : body.merchant;
      const ttlSeconds = BigInt(Math.min(Math.max(Number(body.ttlSeconds ?? 1800), 300), 7 * 86400));
      const params = {
        direction: body.direction === 1 ? 1 : 0,
        merchant: body.merchant,
        beneficiary,
        amount,
        fiatCurrency: fiatBytes3,
        fiatAmountCents,
        ttlSeconds,
        paymentRail: (body.paymentRail || "Local Rail").slice(0, 48),
      };

      const args = [
        body.orderId,
        body.from,
        params,
        { validAfter, validBefore, v: body.v, r: body.r, s: body.s },
      ] as const;

      await publicClient.simulateContract({
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "createOrderWithAuthorization",
        args,
        account,
      });

      const txHash = await walletClient.writeContract({
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "createOrderWithAuthorization",
        args,
        account,
        type: "legacy",
      });

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      return NextResponse.json({
        ok: true,
        txHash,
        explorerUrl: txExplorerUrl(network, txHash),
      });
    }

    const memo = (body.memo || "QoriPay API Checkout").slice(0, 96);
    const instantArgs = [
      body.orderId,
      body.from,
      body.merchant,
      amount,
      fiatBytes3,
      fiatAmountCents,
      memo,
      { validAfter, validBefore, v: body.v, r: body.r, s: body.s },
    ] as const;

    await publicClient.simulateContract({
      address: escrowAddress,
      abi: escrowAbi,
      functionName: "instantCheckoutWithAuthorization",
      args: instantArgs,
      account,
    });

    const txHash = await walletClient.writeContract({
      address: escrowAddress,
      abi: escrowAbi,
      functionName: "instantCheckoutWithAuthorization",
      args: instantArgs,
      account,
      type: "legacy",
    });

    await publicClient.waitForTransactionReceipt({ hash: txHash });
    return NextResponse.json({
      ok: true,
      txHash,
      explorerUrl: txExplorerUrl(network, txHash),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Relay failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
