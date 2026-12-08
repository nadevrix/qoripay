SHELL := /bin/bash
PATH := $(HOME)/.foundry/bin:$(PATH)
.DEFAULT_GOAL := help

AEVUM_RPC  ?= https://rpc-test.qday.info
LOCAL_RPC  ?= http://127.0.0.1:8545
FORK_PORT  ?= 8555
FORK_RPC   ?= http://127.0.0.1:$(FORK_PORT)
FORK_CHAIN := 440050
TUSD8      := 0x456569838f1d43009A91ebA4263147Afd7233483
TUSD8_MM   := 0x4d4b7031D35B74215bebe33F6AF6e682Ea99d0b1
ANVIL_0    := 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
AMOUNT     ?= 100

.PHONY: help install build test test-fork check anvil fork deploy-local deploy-fork deploy-aevum deal demo-fork balance dev

help: ## Show available commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36mmake %-14s\033[0m %s\n", $$1, $$2}'

install: ## Fetch pinned Solidity dependencies (git submodules) and web packages
	git submodule update --init
	cd web && pnpm install

build: ## Compile Solidity contracts and verify Shanghai EVM opcode safety
	cd contracts && forge build
	node tools/check-shanghai.mjs contracts/out

test: ## Run Foundry unit tests locally
	cd contracts && forge test --no-match-path 'test/fork/*' -vv

test-fork: ## Run fork tests against real tUSD8 on Aevum Testnet
	cd contracts && forge test --match-path 'test/fork/*' --fork-url $(AEVUM_RPC) -vv

check: build test ## Compile, verify Shanghai safety, run unit tests and typecheck web
	cd web && pnpm typecheck

anvil: ## Start empty local Shanghai chain on 127.0.0.1:8545 (chain 31337)
	anvil --hardfork shanghai

fork: ## Start local Aevum Testnet fork on 127.0.0.1:8555 (chain 440050)
	anvil --fork-url $(AEVUM_RPC) --hardfork shanghai --chain-id $(FORK_CHAIN) --port $(FORK_PORT)

deploy-local: ## Deploy MockUSD8 + QoriPayEscrow to local anvil
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(LOCAL_RPC) --broadcast --unlocked --sender $(ANVIL_0)

deploy-fork: ## Deploy QoriPayEscrow (with real tUSD8) to local fork
	@test "$$(cast chain-id --rpc-url $(FORK_RPC))" = "$(FORK_CHAIN)" || (echo "Start 'make fork' in another terminal first." && exit 1)
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(FORK_RPC) --broadcast --unlocked --sender $(ANVIL_0)

deploy-aevum: ## Deploy QoriPayEscrow to QDay Aevum Testnet (ACCOUNT=<keystore> [PASSWORD_FILE=<path>])
	@test -n "$(ACCOUNT)" || (echo "Set ACCOUNT=<name>. Import once with: cast wallet import <name> --interactive" && exit 1)
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(AEVUM_RPC) --broadcast --legacy --account $(ACCOUNT) $(if $(PASSWORD_FILE),--password-file $(PASSWORD_FILE),)

deal: ## Fork only: fund TO with AMOUNT tUSD8 and 10 tQDAY
	@test -n "$(TO)" || (echo "Usage: make deal TO=0x... [AMOUNT=100]" && exit 1)
	@cast rpc anvil_setBalance $(TO) 0x8ac7230489e80000 --rpc-url $(FORK_RPC) > /dev/null
	@cast rpc anvil_impersonateAccount $(TUSD8_MM) --rpc-url $(FORK_RPC) > /dev/null
	@cast rpc anvil_setBalance $(TUSD8_MM) 0x56BC75E2D63100000 --rpc-url $(FORK_RPC) > /dev/null
	@cast send $(TUSD8) "configureMinter(address,uint256)" $(TUSD8_MM) 1000000000000000 --from $(TUSD8_MM) --unlocked --rpc-url $(FORK_RPC) > /dev/null
	@cast send $(TUSD8) "mint(address,uint256)" $(TO) $$(cast parse-units $(AMOUNT) 6) --from $(TUSD8_MM) --unlocked --rpc-url $(FORK_RPC) > /dev/null
	@echo "Funded $(TO) with $(AMOUNT) tUSD8 and 10 tQDAY on local fork."

demo-fork: ## Fork only: deploy escrow, write web/.env.local, optionally fund TO=0x... [AMOUNT=200]
	@TO="$(TO)" AMOUNT="$(AMOUNT)" bash tools/demo-fork.sh

balance: ## Show tQDAY and tUSD8 on Aevum Testnet (ADDR=0x..., default: aevum-deployer keystore)
	@bash tools/balance.sh $(ADDR)

dev: ## Start Next.js web app on http://localhost:3000
	cd web && pnpm dev
