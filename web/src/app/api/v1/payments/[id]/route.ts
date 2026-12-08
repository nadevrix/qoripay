import { NextRequest, NextResponse } from "next/server";
import { isHex, type Hex } from "viem";
import {
  bytes3ToCurrency,
  createNetworkClient,
  escrowAbi,
  formatTokenAmount,
  getEscrowAddress,
  isConfiguredAddress,
  ZERO_ADDRESS,
  type NetworkKey,
} from "@/lib/aevum";

const ESCROW_STATUS = ["NONE", "LOCKED", "PROOF_SUBMITTED", "COMPLETED", "REFUNDED"] as const;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isHex(id) || id.length !== 66) {
    return NextResponse.json(
      { ok: false, error: "orderId must be a 32-byte hex string (0x...)" },
      { status: 400 }
    );
  }

  const networkParam = (request.nextUrl.searchParams.get("network") ?? "aevum").toLowerCase();
  const network: NetworkKey =
    networkParam === "fork" || networkParam === "local" ? networkParam : "aevum";

  const escrowAddress = getEscrowAddress(network);
  if (!isConfiguredAddress(escrowAddress)) {
    return NextResponse.json(
      { ok: false, error: `Escrow contract is not configured for network '${network}'.` },
      { status: 503 }
    );
  }

  try {
    const client = createNetworkClient(network);
    const orderId = id as Hex;
    const [order, instant] = await Promise.all([
      client.readContract({
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "getOrder",
        args: [orderId],
      }),
      client.readContract({
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "getInstantPayment",
        args: [orderId],
      }),
    ]);

    if (instant.payer !== ZERO_ADDRESS) {
      return NextResponse.json({
        ok: true,
        type: "instant",
        network,
        paid: true,
        status: "COMPLETED",
        payment: {
          orderId,
          payer: instant.payer,
          merchant: instant.merchant,
          grossTusd8: formatTokenAmount(instant.grossAmount, 6, 6),
          feeTusd8: formatTokenAmount(instant.feeAmount, 6, 6),
          netTusd8: formatTokenAmount(instant.grossAmount - instant.feeAmount, 6, 6),
          currency: bytes3ToCurrency(instant.fiatCurrency),
          fiatAmountCents: Number(instant.fiatAmountCents),
          paidAt: Number(instant.paidAt),
          memo: instant.memo,
        },
      });
    }

    if (order.status !== 0 && order.depositor !== ZERO_ADDRESS) {
      const statusLabel = ESCROW_STATUS[order.status] ?? "UNKNOWN";
      return NextResponse.json({
        ok: true,
        type: "escrow",
        network,
        paid: order.status === 3,
        status: statusLabel,
        order: {
          orderId,
          direction: order.direction === 0 ? "TUSD8_TO_FIAT" : "FIAT_TO_TUSD8",
          depositor: order.depositor,
          beneficiary: order.beneficiary,
          merchant: order.merchant,
          grossTusd8: formatTokenAmount(order.amount, 6, 6),
          feeTusd8: formatTokenAmount(order.feeAmount, 6, 6),
          currency: bytes3ToCurrency(order.fiatCurrency),
          fiatAmountCents: Number(order.fiatAmountCents),
          paymentRail: order.paymentRail,
          fiatReference: order.fiatReference,
          expiresAt: Number(order.expiresAt),
        },
      });
    }

    return NextResponse.json({
      ok: true,
      network,
      paid: false,
      status: "UNPAID",
      orderId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to query on-chain state";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
