import {
  createPublicClient,
  defineChain,
  hexToString,
  http,
  parseAbi,
  stringToHex,
  type AbiEvent,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";

/**
 * QDay Aevum Testnet (Chain ID 44005).
 * Constraints handled by this module:
 * - EVM hardfork is Shanghai (no Cancun opcodes).
 * - RPC supports HTTPS polling only (no WebSockets).
 * - `eth_getLogs` is capped at 1,000 blocks per call (`getLogsChunked` handles this).
 */
export const aevumTestnet = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc-test.qday.info"] },
  },
  blockExplorers: {
    default: { name: "Aevum Explorer", url: "https://explorer-test.qday.info" },
  },
  contracts: {
    multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" },
  },
  testnet: true,
});

export const AEVUM_FORK_CHAIN_ID = 440050;

export const aevumFork = defineChain({
  ...aevumTestnet,
  id: AEVUM_FORK_CHAIN_ID,
  name: "Aevum Fork (Local)",
  rpcUrls: {
    default: { http: ["http://127.0.0.1:8555"] },
  },
  blockExplorers: undefined,
});

export const localAnvil = defineChain({
  id: 31337,
  name: "Local Anvil (Shanghai)",
  nativeCurrency: { name: "Test ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["http://127.0.0.1:8545"] },
  },
  testnet: true,
});

export type NetworkKey = "aevum" | "fork" | "local";

export const TUSD8_ADDRESS: Address = "0x456569838f1d43009A91ebA4263147Afd7233483";
export const TUSD8_DECIMALS = 6;
export const MAX_LOG_RANGE = 1000n;
export const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

export const LINKS = {
  explorer: "https://explorer-test.qday.info",
  faucetWeb: "https://faucet.qday.info",
  qdayChallenge: "https://qday.io/builder-challenge",
  docs: "https://qday.io/news/aevum-testnet-getting-started",
} as const;

export function getEnabledNetworks(): NetworkKey[] {
  const raw = process.env.NEXT_PUBLIC_NETWORKS ?? "aevum,fork";
  const parsed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is NetworkKey => s === "aevum" || s === "fork" || s === "local");
  return parsed.length > 0 ? parsed : ["aevum"];
}

export function getChainConfig(network: NetworkKey) {
  if (network === "fork") return aevumFork;
  if (network === "local") return localAnvil;
  return aevumTestnet;
}

export function getEscrowAddress(network: NetworkKey): Address {
  const map: Record<NetworkKey, string | undefined> = {
    aevum: process.env.NEXT_PUBLIC_ESCROW_AEVUM,
    fork: process.env.NEXT_PUBLIC_ESCROW_FORK,
    local: process.env.NEXT_PUBLIC_ESCROW_LOCAL,
  };
  const addr = map[network]?.trim();
  if (addr && /^0x[0-9a-fA-F]{40}$/.test(addr)) {
    return addr as Address;
  }
  return ZERO_ADDRESS;
}

export function getTokenAddress(network: NetworkKey): Address {
  if (network === "local") {
    const localToken = process.env.NEXT_PUBLIC_LOCAL_TOKEN?.trim();
    if (localToken && /^0x[0-9a-fA-F]{40}$/.test(localToken)) {
      return localToken as Address;
    }
  }
  return TUSD8_ADDRESS;
}

export function getDeployBlock(network: NetworkKey): bigint {
  if (network === "aevum") {
    const raw = process.env.NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM ?? "0";
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? BigInt(Math.floor(parsed)) : 0n;
  }
  return 0n;
}

export function isConfiguredAddress(addr: Address): boolean {
  return addr.toLowerCase() !== ZERO_ADDRESS.toLowerCase();
}

export function createNetworkClient(network: NetworkKey): PublicClient {
  const chain = getChainConfig(network);
  return createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0], { timeout: 15_000 }),
  });
}

export function tusd8Domain(chainId: number, verifyingContract: Address) {
  return {
    name: "tUSD8",
    version: "2",
    chainId,
    verifyingContract,
  } as const;
}

export const RECEIVE_WITH_AUTH_TYPES = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export const erc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
]);

export const escrowAbi = parseAbi([
  "function MAX_FEE_BPS() view returns (uint16)",
  "function token() view returns (address)",
  "function feeRecipient() view returns (address)",
  "function feeBps() view returns (uint16)",
  "function paused() view returns (bool)",
  "function totalVolume() view returns (uint256)",
  "function totalFeesCollected() view returns (uint256)",
  "function totalOrders() view returns (uint256)",
  "function totalRefunds() view returns (uint256)",
  "function totalInstantPayments() view returns (uint256)",
  "function orderAuthorizationNonce(bytes32 orderId, (uint8 direction, address merchant, address beneficiary, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 ttlSeconds, string paymentRail) params) view returns (bytes32)",
  "function instantAuthorizationNonce(bytes32 orderId, address merchant, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, string memo) view returns (bytes32)",
  "function computeFee(uint256 amount) view returns (uint256)",
  "function registerMerchant(string displayName, string supportedRails)",
  "function getMerchant(address merchant) view returns ((bool registered, bool verified, string displayName, string supportedRails, uint64 completedCount, uint64 refundedCount))",
  "function getOrder(bytes32 orderId) view returns ((bytes32 orderId, uint8 direction, uint8 status, address depositor, address beneficiary, address merchant, uint256 amount, uint256 feeAmount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 createdAt, uint64 expiresAt, string paymentRail, string fiatReference))",
  "function getInstantPayment(bytes32 orderId) view returns ((address payer, address merchant, uint256 grossAmount, uint256 feeAmount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 paidAt, string memo))",
  "function createOrder(bytes32 orderId, (uint8 direction, address merchant, address beneficiary, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 ttlSeconds, string paymentRail) params)",
  "function createOrderWithAuthorization(bytes32 orderId, address from, (uint8 direction, address merchant, address beneficiary, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 ttlSeconds, string paymentRail) params, (uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s) auth)",
  "function submitFiatReference(bytes32 orderId, string fiatReference)",
  "function confirmAndSettle(bytes32 orderId)",
  "function refundOrder(bytes32 orderId)",
  "function instantCheckout(bytes32 orderId, address merchant, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, string memo)",
  "function instantCheckoutWithAuthorization(bytes32 orderId, address from, address merchant, uint256 amount, bytes3 fiatCurrency, uint256 fiatAmountCents, string memo, (uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s) auth)",
  "function createMandate(bytes32 mandateId, (address agent, uint256 maxPerPayment, uint256 dailyLimit, uint64 ttlSeconds, uint256 deposit, address[] payees) p)",
  "function fundMandate(bytes32 mandateId, uint256 amount)",
  "function revokeMandate(bytes32 mandateId)",
  "function agentPay(bytes32 mandateId, bytes32 paymentId, address payee, uint256 amount, string memo)",
  "function getMandate(bytes32 mandateId) view returns ((address owner, address agent, uint64 expiresAt, uint64 windowStart, bool revoked, uint256 maxPerPayment, uint256 dailyLimit, uint256 spentInWindow, uint256 balance, uint256 totalSpent))",
  "function getMandatePayees(bytes32 mandateId) view returns (address[])",
  "function mandateSpendableNow(bytes32 mandateId) view returns (uint256)",
  "event MandateCreated(bytes32 indexed mandateId, address indexed owner, address indexed agent, uint256 maxPerPayment, uint256 dailyLimit, uint64 expiresAt)",
  "event MandateRevoked(bytes32 indexed mandateId, uint256 refunded)",
  "event AgentPaid(bytes32 indexed mandateId, bytes32 indexed paymentId, address indexed payee, uint256 amount, uint256 feeAmount, uint256 spentInWindow)",
  "error ContractPaused()",
  "error ZeroAmount()",
  "error MandateInactive(bytes32 mandateId)",
  "error NotMandateAgent()",
  "error NotMandateOwner()",
  "error PayeeNotAllowed(address payee)",
  "error ExceedsPerPaymentLimit(uint256 amount, uint256 limit)",
  "error ExceedsDailyLimit(uint256 amount, uint256 remaining)",
  "error InsufficientMandateBalance(uint256 amount, uint256 balance)",
  "event MerchantRegistered(address indexed merchant, string displayName, string supportedRails)",
  "event OrderCreated(bytes32 indexed orderId, uint8 indexed direction, address indexed depositor, address beneficiary, address merchant, uint256 amount, uint256 feeAmount, bytes3 fiatCurrency, uint256 fiatAmountCents, uint64 expiresAt, string paymentRail)",
  "event FiatReferenceSubmitted(bytes32 indexed orderId, address indexed submittedBy, string fiatReference)",
  "event OrderSettled(bytes32 indexed orderId, address indexed beneficiary, uint256 netAmount, uint256 feeAmount)",
  "event OrderRefunded(bytes32 indexed orderId, address indexed depositor, uint256 refundAmount)",
  "event InstantPaid(bytes32 indexed orderId, address indexed payer, address indexed merchant, uint256 grossAmount, uint256 feeAmount, bytes3 fiatCurrency, uint256 fiatAmountCents, string memo)",
]);

export function currencyToBytes3(code: string): Hex {
  return stringToHex(code.slice(0, 3).toUpperCase(), { size: 3 });
}

export function bytes3ToCurrency(hex: Hex): string {
  try {
    return hexToString(hex, { size: 3 }).replace(/\0/g, "");
  } catch {
    return "USD";
  }
}

export function txExplorerUrl(network: NetworkKey, hash: string): string | null {
  if (network !== "aevum") return null;
  return `${LINKS.explorer}/tx/${hash}`;
}

export function addressExplorerUrl(network: NetworkKey, address: string): string | null {
  if (network !== "aevum") return null;
  return `${LINKS.explorer}/address/${address}`;
}

/**
 * Fetches logs in 1,000-block chunks to respect QDay Aevum RPC limits.
 */
export async function getLogsChunked(
  client: PublicClient,
  params: {
    address: Address;
    event?: AbiEvent;
    fromBlock?: bigint;
    toBlock?: bigint;
  }
) {
  const latest = params.toBlock ?? (await client.getBlockNumber());
  // Default to last 5,000 blocks when no deploy block is provided to keep UI fast.
  const start =
    params.fromBlock !== undefined && params.fromBlock > 0n
      ? params.fromBlock
      : latest > 5000n
        ? latest - 5000n
        : 0n;

  const logs = [];
  for (let from = start; from <= latest; from += MAX_LOG_RANGE) {
    const to = from + MAX_LOG_RANGE - 1n > latest ? latest : from + MAX_LOG_RANGE - 1n;
    const chunk = await client.getLogs({
      address: params.address,
      event: params.event,
      fromBlock: from,
      toBlock: to,
    });
    logs.push(...chunk);
  }
  return logs;
}

export function formatTokenAmount(raw: bigint, decimals = TUSD8_DECIMALS, digits = 2): string {
  const divisor = 10n ** BigInt(decimals);
  const whole = raw / divisor;
  const frac = raw % divisor;
  const fracStr = frac.toString().padStart(decimals, "0").slice(0, digits);
  return `${whole.toLocaleString("en-US")}.${fracStr}`;
}

export function shortAddress(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}
