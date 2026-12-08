# Security Model

QoriPay moves stablecoins, so the contract is written to fail closed and to keep user funds recoverable in every path. This document lists what the system trusts, what it defends against, and how each defence is tested.

> Testnet software. `QoriPayEscrow` has not been audited. Do not use it with mainnet funds.

## Trust assumptions

| Actor | Can | Cannot |
|---|---|---|
| **Depositor** (whoever locked tUSD8) | Release funds to the beneficiary with `confirmAndSettle`. | Take funds back before expiry while the counterparty may already have paid in Bs. |
| **Beneficiary / merchant** | Cancel at any time with a 0 % fee refund to the depositor; submit a Bs payment reference. | Withdraw escrowed funds to itself without the depositor's confirmation. |
| **Anyone** | Trigger the refund of an expired order that has no Bs reference. | Redirect a refund: it always goes to the original depositor. |
| **Agent key** (mandate) | Pay allow-listed payees within the per-payment cap, the rolling 24 h limit and the remaining budget, until expiry. | Pay anyone else, exceed any limit, top up, extend or revoke its own mandate. |
| **Relayer** (`/api/relay`) | Pay gas for a buyer's EIP-3009 signature. | Change merchant, beneficiary, amount, currency, TTL, rail or memo (see "Intent-bound nonces"). |
| **Owner** (deployer) | Pause new orders, set the fee up to the immutable 5 % cap, verify merchants, arbitrate disputed orders. | Block refunds (refunds work while paused); raise the fee above 5 %; move funds of completed orders. |

## Defences

### Intent-bound EIP-3009 nonces
Gasless payments use `receiveWithAuthorization`, which only the escrow contract can redeem. The EIP-3009 nonce the buyer signs is derived from **every payment parameter**:

```solidity
instantAuthorizationNonce(orderId, merchant, amount, fiatCurrency, fiatAmountCents, memo)
orderAuthorizationNonce(orderId, OrderParams)
```

A relayer or mempool observer that copies the signature and swaps the merchant gets a different nonce, so the tUSD8 signature check reverts. Regression tests: `test_InstantCheckoutGasless_RelayerCannotRedirectPayment`, `test_GaslessOrder_RelayerCannotSwapMerchant`.

### Agent spending mandates
- Least privilege by construction: one agent key, a mandatory non-empty payee allowlist (max 10), an agent that cannot be the owner, and a mandatory expiry of at most 30 days.
- Limits checked cheapest-first on every `agentPay`: status/expiry, allowlist, per-payment cap, rolling 24 h window, remaining budget. Each violation reverts with a typed error (`PayeeNotAllowed`, `ExceedsPerPaymentLimit`, `ExceedsDailyLimit`, `InsufficientMandateBalance`, `MandateInactive`), so clients pre-flight with `eth_call` and a blocked payment never reaches the chain.
- `revokeMandate` refunds the unspent budget immediately and works while the contract is paused; `setPaused` stops all agent spending at once.
- Agent payments are recorded like checkouts (`getInstantPayment`) and emit `AgentPaid`, so every spend is auditable on-chain.

Tests: `contracts/test/Mandates.t.sol` (13 tests).

### Funds are never trapped
- `refundOrder` is callable while the contract is paused.
- Every order has a TTL between 5 minutes and 7 days; after expiry without a Bs reference, anyone can return the funds to the depositor.
- Refunds always charge 0 %.

Tests: `test_RefundOnExpiry_ZeroFee_EvenWhenPaused`, `test_Revoke_RefundsUnspentAndStopsAgent_EvenWhenPaused`.

### Bounded fees
`MAX_FEE_BPS = 500` is a compile-time constant. The fee of each escrow order is fixed when the order is created, so a later fee change cannot touch locked funds. Test: `test_CannotExceedMaxFeeCap`.

### Contract hygiene
- OpenZeppelin `SafeERC20` and `ReentrancyGuard` on every state-changing transfer path; state is written before external calls.
- Compiled for the **Shanghai** EVM that Aevum runs. `tools/check-shanghai.mjs` fails the build if any Cancun-only opcode (`MCOPY`, `TLOAD`, `TSTORE`, blob opcodes) appears in the bytecode.

### Off-chain API
- `x-api-key` is required on `/api/v1/orders` and compared in constant time.
- Order creation only returns a signed `payment_intent.created` preview. Merchants must confirm payment on-chain through `GET /api/v1/payments/{orderId}`; the API never signs a "succeeded" event for a payment it has not observed.
- Webhook signatures cover `t.body`; both SDKs reject timestamps more than 5 minutes old.
- The relayer simulates every transaction before sending, caps the signature window at 1 hour, and refuses well-known public Anvil keys on chain `44005`.
- Secrets (`RELAYER_PRIVATE_KEY`, `QORIPAY_WEBHOOK_SECRET`) live only in server-side environment variables, never in the repository.

## Known limitations

- Disputes in `PROOF_SUBMITTED` are resolved by a single owner key. Production needs a multisig and a time-locked arbitration module.
- Bolivian bank rails and the BOB rate are simulated; only the payment reference is anchored on-chain.
- The sandbox API key `qp_test_demo_2026` is public by design for judges and testers.

## Reporting a vulnerability

Please open a private security advisory on this repository (GitHub → Security → Report a vulnerability) instead of a public issue.
