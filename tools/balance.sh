#!/usr/bin/env bash
# Show tQDAY (gas) and tUSD8 balances of an address on QDay Aevum Testnet.
#   tools/balance.sh 0xYourAddress
#   tools/balance.sh            # defaults to the aevum-deployer keystore address
set -euo pipefail
export PATH="$HOME/.foundry/bin:$PATH"

RPC="${AEVUM_RPC:-https://rpc-test.qday.info}"
TUSD8="0x456569838f1d43009A91ebA4263147Afd7233483"
ADDR="${1:-}"

if [ -z "$ADDR" ]; then
  PASS_FILE="${PASSWORD_FILE:-$HOME/.foundry/aevum-deployer.password}"
  ADDR="$(cast wallet address --account "${ACCOUNT:-aevum-deployer}" --password-file "$PASS_FILE")"
fi

NATIVE="$(cast balance "$ADDR" --rpc-url "$RPC" --ether)"
RAW="$(cast call "$TUSD8" "balanceOf(address)(uint256)" "$ADDR" --rpc-url "$RPC" | awk '{print $1}')"
TOKENS="$(cast to-unit "$RAW" 6)"

echo "Address: $ADDR"
echo "tQDAY:   $NATIVE"
echo "tUSD8:   $TOKENS"
