// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {QoriPayEscrow} from "../src/QoriPayEscrow.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @notice Deploys QoriPayEscrow to local Anvil (with MockUSD8), a local Aevum fork, or QDay Aevum Testnet (44005).
contract Deploy is Script {
    address constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    uint16 constant DEFAULT_FEE_BPS = 50; // 0.50%

    function run() external returns (QoriPayEscrow escrow, address tokenAddress) {
        uint256 chainId = block.chainid;
        address feeRecipient = vm.envOr("FEE_RECIPIENT", msg.sender);
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(DEFAULT_FEE_BPS)));

        vm.startBroadcast();

        if (chainId == 31337) {
            MockUSD8 mock = new MockUSD8();
            tokenAddress = address(mock);
            console2.log("MockUSD8 deployed:", tokenAddress);
        } else {
            // Chain 44005 (QDay Aevum Testnet) or 440050 (local Aevum fork)
            tokenAddress = AEVUM_TUSD8;
            console2.log("Using Aevum tUSD8:", tokenAddress);
        }

        escrow = new QoriPayEscrow(IERC20(tokenAddress), feeRecipient, feeBps, msg.sender);
        // Register deployer as initial verified demo Bolivia LP/merchant for Confirmation of Payee.
        escrow.registerMerchant("QoriPay Bolivia Desk", "BOB QR Simple, ACH Bancario Bolivia");
        escrow.setMerchantVerified(msg.sender, true);

        vm.stopBroadcast();

        console2.log("QoriPayEscrow deployed:", address(escrow));
        console2.log("Fee Recipient:", feeRecipient);
        console2.log("Fee BPS:", feeBps);
        console2.log("Chain ID:", chainId);
    }
}
