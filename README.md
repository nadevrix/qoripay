<div align="center">

<img src="web/src/app/icon.svg" width="72" alt="QoriPay mark" />

# QoriPay

**Charge in bolivianos. Settle in tUSD8.**

Non-custodial escrow, payment links and spend-capped payment agents for Bolivian merchants, built on **QDay Aevum Testnet** (chain `44005`).

[Live demo](https://qoripay-ten.vercel.app) · [Architecture](#architecture) · [Security model](SECURITY.md) · [Merchant SDKs](sdk/README.md) · [Guía en español](docs/GUIA_ES.md)

[![CI](https://github.com/nadevrix/qoripay/actions/workflows/ci.yml/badge.svg)](https://github.com/nadevrix/qoripay/actions/workflows/ci.yml)
![Solidity 0.8.24](https://img.shields.io/badge/Solidity-0.8.24-363636)
![EVM Shanghai](https://img.shields.io/badge/EVM-Shanghai-F2B705)
![License MIT](https://img.shields.io/badge/license-MIT-16133B)

<img src="docs/screenshots/landing.png" alt="QoriPay landing page: a QR Simple charge in bolivianos settling in tUSD8" width="900" />

</div>

> Built for **Aevum Builder Challenge #1** · Track: payments / invoice payments / business payment tools.

---

## The problem

Bolivian businesses price everything in bolivianos (Bs) and get paid through the interbank **QR Simple** standard, bank transfers (ACH) and mobile wallets. Holding or receiving dollars is hard: access to USD is rationed and informal exchange carries counterparty risk. A merchant who wants to accept a dollar stablecoin today has two bad options: trust an OTC desk with the funds, or ask customers to understand wallets, gas and token decimals.

## What QoriPay does

| | |
|---|---|
| **Escrow both ways** | Lock tUSD8 to sell it for Bs, or lock it as a liquidity provider so a buyer can purchase it with Bs. The contract holds the funds, not QoriPay. |
| **Reversible by design** | If the Bs payment never arrives, the order expires and anyone can return 100 % of the tUSD8 to the depositor, at 0 % fee, even while the contract is paused. |
| **Checkout in Bs** | One API call quotes a price in Bs and returns a hosted payment link. The buyer pays in tUSD8 (with gas, or gasless through EIP-3009) and the contract splits merchant net and fee atomically. |
| **Payment agents with limits** | A merchant pre-funds a budget that one agent key (a payout bot) may spend on allow-listed suppliers, within a per-payment cap and a rolling 24-hour limit, until it expires or the merchant revokes it with one click. The contract enforces every limit. |
| **Confirmation of payee** | Merchants register a display name and supported rails on-chain, so payers see who they pay before they sign. Only the operator can grant the verified badge. |
| **Installable app** | The web app installs on Android, iPhone and desktop from the browser (PWA), with shortcuts to Get paid, Convert and Agents. |

### What is live and what is simulated

| Layer | Status |
|---|---|
| Escrow, refunds, fee split, merchant registry (`QoriPayEscrow.sol`) | **On-chain**, runs against the official tUSD8 contract |
| Gasless EIP-3009 payments through the relayer | **On-chain** |
| Agent spending mandates (caps, allowlist, expiry, revocation) | **On-chain** |
| QR Simple / ACH / mobile wallet transfers in Bs | **Simulated**: the payment reference is written on-chain, but no bank is called |
| Bs / tUSD8 rate (default 6.96) | **Simulated** reference rate |

---

## Screenshots

| Convert tUSD8 ⇄ Bs | Escrow room |
|---|---|
| <img src="docs/screenshots/convert.png" alt="Converter with rail selection and visual money flow" /> | <img src="docs/screenshots/escrow-room.png" alt="Escrow room with status track and simulated QR Simple receipt" /> |

| Get paid with a link | Payment agents |
|---|---|
| <img src="docs/screenshots/checkout.png" alt="Merchant API panel next to the hosted payment sheet" /> | <img src="docs/screenshots/agents.png" alt="Agent mandate with daily and budget meters, an allowed payment and blocked attempts" /> |

<p align="center"><img src="docs/screenshots/architecture.png" alt="Architecture diagram from buyer to relayer to contract" width="900" /></p>

---

## Architecture

```mermaid
flowchart LR
    B[Buyer wallet] -- "EIP-3009 signature<br/>(intent-bound nonce)" --> R["/api/relay<br/>pays gas, legacy tx"]
    B -- "approve + call" --> C
    R --> C[(QoriPayEscrow<br/>Aevum 44005)]
    M[Merchant backend] -- "POST /api/v1/orders<br/>price in Bs" --> API[Next.js API]
    API -- hosted checkout link --> B
    C -- "net 99.5 %" --> MW[Merchant / LP]
    C -- "fee 0.5 %" --> F[Fee treasury]
    C -- "refund 100 %, 0 % fee" --> B
    MW -- "Bs reference<br/>(QR Simple / ACH, simulated)" --> C
    API -- "GET /api/v1/payments/:id<br/>reads contract state" --> C
```

### Escrow order lifecycle

```mermaid
stateDiagram-v2
    [*] --> LOCKED: createOrder / createOrderWithAuthorization
    LOCKED --> PROOF_SUBMITTED: submitFiatReference (Bs receipt)
    LOCKED --> COMPLETED: confirmAndSettle (depositor or owner)
    PROOF_SUBMITTED --> COMPLETED: confirmAndSettle
    LOCKED --> REFUNDED: refundOrder (beneficiary, owner, or anyone after expiry)
    PROOF_SUBMITTED --> REFUNDED: refundOrder (beneficiary or owner)
    COMPLETED --> [*]
    REFUNDED --> [*]
```

### Contract interface

| Function | Who calls it | What it does |
|---|---|---|
| `createOrder(orderId, params)` | Depositor | Locks tUSD8 (approve + call). |
| `createOrderWithAuthorization(orderId, from, params, auth)` | Relayer | Same, gasless for the depositor. |
| `submitFiatReference(orderId, ref)` | Order party | Anchors the Bs payment reference. |
| `confirmAndSettle(orderId)` | Depositor / owner | Releases net to beneficiary and fee to treasury. |
| `refundOrder(orderId)` | Beneficiary / owner / anyone after expiry | Returns 100 % to the depositor. Works while paused. |
| `instantCheckout(...)` / `instantCheckoutWithAuthorization(...)` | Buyer / relayer | One-shot merchant payment with atomic fee split. |
| `createMandate(id, params)` / `fundMandate(id, amount)` | Merchant | Pre-fund an agent budget with caps, payee allowlist and expiry (max 30 days). |
| `agentPay(id, paymentId, payee, amount, memo)` | Agent key only | Pay an allow-listed payee within every limit; fee split atomically. |
| `revokeMandate(id)` | Merchant | Stop the agent instantly and refund the unspent budget. Works while paused. |
| `mandateSpendableNow(id)` | Anyone | What the agent can still spend right now. |
| `registerMerchant(name, rails)` / `setMerchantVerified(addr, bool)` | Merchant / owner | Confirmation-of-payee registry. |
| `orderAuthorizationNonce(...)` / `instantAuthorizationNonce(...)` | Clients | The EIP-3009 nonce the buyer must sign. |

### Aevum-specific engineering

- **Shanghai EVM.** `evm_version = "shanghai"`, Solidity `0.8.24`, OpenZeppelin `v5.0.2`. `tools/check-shanghai.mjs` scans the bytecode and fails the build on Cancun-only opcodes.
- **Official tUSD8** (`0x4565…3483`, 6 decimals) with EIP-3009 `receiveWithAuthorization`.
- **Legacy (type-0) transactions** in the deploy script and the relayer.
- **1,000-block log chunking** over HTTPS (`getLogsChunked` in `web/src/lib/aevum.ts`), no WebSockets.

---

## Security

Read the full model in [SECURITY.md](SECURITY.md). Highlights:

- **The relayer cannot redirect payments.** The EIP-3009 nonce is a hash of the contract, the order id and every payment parameter, so changing the merchant invalidates the signature. Two regression tests cover this attack.
- **Funds cannot be trapped.** Refunds work while paused, every order expires (5 min – 7 days), and expired orders can be refunded by anyone.
- **Agents are boxed in.** A mandate names one agent key, a non-empty payee allowlist, a per-payment cap, a rolling 24 h limit and a mandatory expiry. Every violation reverts with a typed error, so the UI pre-flights payments with `eth_call` and shows exactly which rule blocked them. The owner revokes instantly, even while paused.
- **Bounded fees.** Immutable 5 % cap; an order's fee is fixed at creation.
- **API.** Constant-time API key check; creation returns only a signed `payment_intent.created` preview; webhook HMAC covers the timestamp and SDKs reject replays older than 5 minutes.

---

## Deployments

| Network | Chain ID | Contract | Address |
|---|---|---|---|
| QDay Aevum Testnet | `44005` | tUSD8 (official) | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| QDay Aevum Testnet | `44005` | `QoriPayEscrow` | Pending testnet gas, see below |
| Local Aevum fork | `440050` | `QoriPayEscrow` | `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9` (deterministic via `make demo-fork`) |

**Status.** The web faucet requires an Ethereum-mainnet balance and the Discord faucet was empty during the build window, so the contract has not been broadcast to `44005` yet. Until it is, the [live demo](https://qoripay-ten.vercel.app) runs every flow (escrow, payment links, agents, dashboard) on `web/src/lib/sim.ts`, a local engine that applies the contract's rules in the same order and with the same error names, so it blocks exactly what the chain would. The on-chain flow runs on a **local fork of Aevum Testnet** that executes the real tUSD8 contract code and state. Setting `NEXT_PUBLIC_ESCROW_AEVUM` switches the same screens to live transactions. Deploying to `44005` is one command once the deployer has gas:

```bash
make deploy-aevum ACCOUNT=aevum-deployer PASSWORD_FILE=~/.foundry/aevum-deployer.password
```

---

## Quickstart

**Requirements:** Node.js 22+, pnpm, [Foundry](https://getfoundry.sh).

```bash
git clone --recursive https://github.com/nadevrix/qoripay.git
cd qoripay
make install   # forge deps + web packages
make check     # build, Shanghai opcode check, unit tests, web typecheck
```

### Run the full on-chain flow on an Aevum fork (no faucet needed)

```bash
# terminal 1: fork of Aevum Testnet on 127.0.0.1:8555, chain 440050
make fork

# terminal 2: deploy the escrow, write web/.env.local, fund your wallet
cp web/.env.example web/.env.local          # first time only; keep "fork" in NEXT_PUBLIC_NETWORKS
make demo-fork TO=<your MetaMask address> AMOUNT=200
make dev                                    # http://localhost:3000
```

Add the network to MetaMask: RPC `http://127.0.0.1:8555`, chain ID `440050`, symbol `tQDAY`.

### All commands

| Command | Description |
|---|---|
| `make build` | Compile contracts and reject Cancun-only opcodes. |
| `make test` | Foundry unit tests. |
| `make test-fork` | Fork test against the live tUSD8 contract on `44005`. |
| `make check` | `build` + `test` + web typecheck. |
| `make fork` | Local Aevum fork on port 8555. |
| `make demo-fork TO=0x… [AMOUNT=200]` | Deploy on the fork, update `web/.env.local`, fund a wallet. |
| `make deploy-aevum ACCOUNT=… [PASSWORD_FILE=…]` | Deploy to Aevum Testnet with an encrypted Foundry keystore. |
| `make balance [ADDR=0x…]` | Show tQDAY and tUSD8 balances on Aevum Testnet. |
| `make dev` | Start the web app. |

---

## Testing

| Suite | Command | Covers |
|---|---|---|
| Unit, 22 tests | `make test` | Escrow: off-ramp settle, on-ramp reverse flow, gasless escrow and checkout, **two relayer-redirect attacks**, refund on expiry while paused, fee cap, merchant registry. Agents: per-payment cap, rolling daily limit and reset, payee allowlist, agent-only spending, expiry, budget exhaustion, revocation refund while paused, pause kill switch, unsafe-parameter rejection. |
| Fork, real tUSD8 | `make test-fork` | Gasless checkout against the live tUSD8 contract state from `44005`. |
| End to end | `make fork`, `make demo-fork`, `make dev`, then `node sdk/examples/e2e-fork-checkout.mjs` | `POST /api/v1/orders` → EIP-3009 signature → `/api/relay` → `GET /api/v1/payments/:id`. |
| CI | GitHub Actions | `forge fmt --check`, build, opcode check, unit tests, web typecheck and production build on every push. |

---

## REST API

Base URL: `https://qoripay-ten.vercel.app` (sandbox key `qp_test_demo_2026`).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/rates?amount=100&side=TUSD8` | Bs reference rate, rails and live `feeBps`. |
| `POST` | `/api/v1/orders` | Quote in Bs, hosted checkout path and a signed `payment_intent.created` preview. Requires `x-api-key`. |
| `GET` | `/api/v1/payments/{orderId}?network=aevum` | Settlement status read from the contract (`UNPAID`, `LOCKED`, `COMPLETED`, `REFUNDED`…). |
| `POST` | `/api/relay` | Gasless relayer for EIP-3009 signatures (disabled unless `RELAYER_PRIVATE_KEY` is set). |

```bash
curl -s -X POST https://qoripay-ten.vercel.app/api/v1/orders \
  -H 'Content-Type: application/json' -H 'x-api-key: qp_test_demo_2026' \
  -d '{"amount":69.6,"amountType":"BOB","rail":"QR_SIMPLE","memo":"Factura #1042"}'
```

Treat a payment as final only when `GET /api/v1/payments/{orderId}` returns `COMPLETED`.

### Merchant SDKs

Zero-dependency clients in [`sdk/`](sdk/README.md): TypeScript (`QoriPayClient`) and PHP (`QoriPay\QoriPayClient`) with `createPayment`, `getPaymentStatus` and `verifyWebhookSignature`.

---

## Configuration

Copy `web/.env.example` to `web/.env.local`.

| Variable | Scope | Description |
|---|---|---|
| `NEXT_PUBLIC_NETWORKS` | client | Networks in the selector: `aevum`, `fork`, `local`. Production uses `aevum`. |
| `NEXT_PUBLIC_ESCROW_AEVUM` | client | `QoriPayEscrow` on `44005`. Zero address keeps the app in demo mode. |
| `NEXT_PUBLIC_ESCROW_FORK` | client | Escrow on the local fork (written by `make demo-fork`). |
| `NEXT_PUBLIC_ESCROW_LOCAL`, `NEXT_PUBLIC_LOCAL_TOKEN` | client | Plain Anvil `31337` with `MockUSD8`. |
| `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` | client | Deployment block, speeds up log scans. |
| `NEXT_PUBLIC_DEFAULT_MERCHANT` | client | Merchant prefilled in the UI and API. |
| `RELAYER_PRIVATE_KEY` | server | Testnet-only key that pays gas for gasless payments. Public Anvil keys are refused on `44005`. |
| `QORIPAY_API_KEY` | server | API key for `/api/v1/orders` (default sandbox key). |
| `QORIPAY_WEBHOOK_SECRET` | server | HMAC secret for webhook signatures. |

---

## Repository layout

```text
contracts/
  src/QoriPayEscrow.sol        escrow, instant checkout, payee registry
  src/mocks/MockUSD8.sol       EIP-3009 tUSD8 stand-in for plain Anvil
  script/Deploy.s.sol          deploys to Anvil, the fork or Aevum
  test/                        escrow, mandate and Aevum fork tests
web/                           Next.js 15 app (UI + REST API + relayer)
  src/app/                     pages and /api routes
  src/components/visuals.tsx   SVG illustrations (aguayo band, coin, Bs note, QR, agent)
  src/lib/sim.ts               local engine that mirrors the contract rules for the hosted demo
  src/lib/                     chain config, log chunking, rates, i18n
sdk/                           TypeScript and PHP merchant SDKs, examples
tools/                         Shanghai opcode checker, fork demo setup
docs/                          Spanish guide, screenshots
```

---

## Roadmap

1. **Real rails.** Partner with a Bolivian PSP or exchange desk so QR Simple confirmations arrive as signed webhooks instead of manual references.
2. **Dispute module.** Replace the single owner arbiter with a multisig plus a time-locked appeal window.
3. **Agent SDK.** A small client so payout bots and AI agents can hold a mandate key and pay per request (HTTP 402 style) within the merchant's limits.
4. **Mainnet.** Launch with QDay mainnet (February 2027) and post-quantum account support.
5. **Store plugins.** WooCommerce and Shopify plugins on top of the PHP and TypeScript SDKs.

**Business model:** a protocol fee on settled volume (0.5 % default, hard-capped at 5 %), with refunds always free.

---

## License

[MIT](LICENSE). Third-party attributions in [NOTICE.md](NOTICE.md).
