import { NextRequest, NextResponse } from "next/server";
import {
  createNetworkClient,
  escrowAbi,
  getEscrowAddress,
  getTokenAddress,
  isConfiguredAddress,
  TUSD8_DECIMALS,
  type NetworkKey,
} from "@/lib/aevum";
import {
  BOLIVIA_CURRENCY,
  BOLIVIA_RAILS,
  DEFAULT_BOB_RATE,
  DEFAULT_FEE_BPS,
  quoteBobToTusd8,
  quoteTusd8ToBob,
} from "@/lib/rates";

export async function GET(request: NextRequest) {
  const networkParam = (request.nextUrl.searchParams.get("network") ?? "aevum").toLowerCase();
  const network: NetworkKey =
    networkParam === "fork" || networkParam === "local" ? networkParam : "aevum";

  const escrowAddress = getEscrowAddress(network);
  const tokenAddress = getTokenAddress(network);
  let feeBps = DEFAULT_FEE_BPS;
  let paused = false;

  if (isConfiguredAddress(escrowAddress)) {
    try {
      const client = createNetworkClient(network);
      const [chainFeeBps, chainPaused] = await Promise.all([
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "feeBps" }),
        client.readContract({ address: escrowAddress, abi: escrowAbi, functionName: "paused" }),
      ]);
      feeBps = Number(chainFeeBps);
      paused = Boolean(chainPaused);
    } catch {
      // Fallback to default fee when local RPC is offline.
    }
  }

  const amountParam = Number(request.nextUrl.searchParams.get("amount") ?? "100");
  const rateParam = Number(request.nextUrl.searchParams.get("rate") ?? String(DEFAULT_BOB_RATE));
  const sideParam = request.nextUrl.searchParams.get("side") ?? "TUSD8";

  const sampleQuote =
    sideParam === "BOB"
      ? quoteBobToTusd8(amountParam, rateParam, feeBps)
      : quoteTusd8ToBob(amountParam, rateParam, feeBps);

  return NextResponse.json({
    ok: true,
    network,
    chainId: network === "fork" ? 440050 : network === "local" ? 31337 : 44005,
    country: "Bolivia",
    fiatCurrency: BOLIVIA_CURRENCY,
    referenceRatePerUsd: rateParam > 0 ? rateParam : DEFAULT_BOB_RATE,
    token: {
      symbol: "tUSD8",
      decimals: TUSD8_DECIMALS,
      address: tokenAddress,
    },
    escrowAddress,
    feeBps,
    paused,
    ratesDisclaimer:
      "Reference Bs (BOB) FX rate and local QR Simple / ACH rails are simulated for QDay Aevum Testnet.",
    rails: BOLIVIA_RAILS,
    sampleQuote,
    timestamp: new Date().toISOString(),
  });
}
