#!/usr/bin/env bash
# One-shot demo setup on the local Aevum fork (chain 440050, real tUSD8 bytecode/state).
# Requires `make fork` running in another terminal.
#   1. Deploys QoriPayEscrow (registers + verifies the deployer as demo Bolivia LP)
#   2. Writes the new address into web/.env.local (NEXT_PUBLIC_ESCROW_FORK)
#   3. Optionally funds TO with AMOUNT tUSD8 + 10 tQDAY
set -euo pipefail
export PATH="$HOME/.foundry/bin:$PATH"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FORK_RPC="${FORK_RPC:-http://127.0.0.1:8555}"
ENV_FILE="$ROOT/web/.env.local"
TO="${TO:-}"
AMOUNT="${AMOUNT:-200}"

if [ "$(cast chain-id --rpc-url "$FORK_RPC" 2>/dev/null || true)" != "440050" ]; then
  echo "Aevum fork not running on $FORK_RPC. Start it first: make fork" >&2
  exit 1
fi

echo "==> Deploying QoriPayEscrow to Aevum fork (440050)..."
OUT="$(cd "$ROOT" && make --no-print-directory deploy-fork 2>&1)"
ESCROW="$(grep -oE 'QoriPayEscrow deployed: 0x[0-9a-fA-F]{40}' <<<"$OUT" | awk '{print $3}')"
if [ -z "$ESCROW" ]; then
  echo "$OUT" >&2
  echo "Deployment failed: escrow address not found in output." >&2
  exit 1
fi
echo "    QoriPayEscrow: $ESCROW"

[ -f "$ENV_FILE" ] || cp "$ROOT/web/.env.example" "$ENV_FILE"
if grep -q '^NEXT_PUBLIC_ESCROW_FORK=' "$ENV_FILE"; then
  sed -i.bak "s|^NEXT_PUBLIC_ESCROW_FORK=.*|NEXT_PUBLIC_ESCROW_FORK=$ESCROW|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
else
  echo "NEXT_PUBLIC_ESCROW_FORK=$ESCROW" >>"$ENV_FILE"
fi
if ! grep -qE '^NEXT_PUBLIC_NETWORKS=.*fork' "$ENV_FILE"; then
  echo "    NOTE: add 'fork' to NEXT_PUBLIC_NETWORKS in web/.env.local to see the fork in the UI."
fi
echo "==> web/.env.local updated (restart 'make dev' so Next.js picks up the new address)."

if [ -n "$TO" ]; then
  echo "==> Funding $TO with $AMOUNT tUSD8 + 10 tQDAY on the fork..."
  (cd "$ROOT" && make --no-print-directory deal TO="$TO" AMOUNT="$AMOUNT")
fi

echo
echo "Demo ready. MetaMask network: RPC $FORK_RPC, chain ID 440050, symbol tQDAY."
