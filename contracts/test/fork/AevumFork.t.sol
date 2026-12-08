// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {QoriPayEscrow} from "../../src/QoriPayEscrow.sol";

/// @notice Fork test against the real tUSD8 contract on QDay Aevum Testnet (Chain 44005).
contract AevumForkTest is Test {
    address constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    address constant TUSD8_MASTER_MINTER = 0x4d4b7031D35B74215bebe33F6AF6e682Ea99d0b1;

    QoriPayEscrow internal escrow;
    address internal owner = makeAddr("owner");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal lpMerchant = makeAddr("lpMerchant");
    address internal buyer;
    uint256 internal buyerPk;

    function setUp() public {
        (buyer, buyerPk) = makeAddrAndKey("forkBuyer");
        escrow = new QoriPayEscrow(IERC20(AEVUM_TUSD8), feeRecipient, 50, owner);

        // Mint real tUSD8 on the fork via master minter impersonation
        vm.deal(TUSD8_MASTER_MINTER, 10 ether);
        vm.startPrank(TUSD8_MASTER_MINTER);
        (bool ok1,) = AEVUM_TUSD8.call(
            abi.encodeWithSignature(
                "configureMinter(address,uint256)", TUSD8_MASTER_MINTER, 1_000_000_000_000
            )
        );
        require(ok1, "configureMinter failed");
        (bool ok2,) = AEVUM_TUSD8.call(abi.encodeWithSignature("mint(address,uint256)", buyer, 100_000_000));
        require(ok2, "mint failed");
        vm.stopPrank();
    }

    function _signForkAuth(bytes32 nonce, uint256 amount, uint256 validAfter, uint256 validBefore)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 domainSep = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("tUSD8"),
                keccak256("2"),
                block.chainid,
                AEVUM_TUSD8
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
                ),
                buyer,
                address(escrow),
                amount,
                validAfter,
                validBefore,
                nonce
            )
        );
        (v, r, s) = vm.sign(buyerPk, keccak256(abi.encodePacked("\x19\x01", domainSep, structHash)));
    }

    function test_RealTusd8GaslessCheckoutAndEscrow() public {
        bytes32 orderId = keccak256("fork-bob-order-1");
        uint256 amount = 20_000_000; // 20 tUSD8
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 1 hours;

        bytes32 nonce = escrow.instantAuthorizationNonce(
            orderId, lpMerchant, amount, bytes3("BOB"), 13_920, "Fork API Checkout Bolivia"
        );
        (uint8 v, bytes32 r, bytes32 s) = _signForkAuth(nonce, amount, validAfter, validBefore);

        escrow.instantCheckoutWithAuthorization(
            orderId,
            buyer,
            lpMerchant,
            amount,
            bytes3("BOB"),
            13_920, // Bs 139.20
            "Fork API Checkout Bolivia",
            QoriPayEscrow.AuthData({validAfter: validAfter, validBefore: validBefore, v: v, r: r, s: s})
        );

        assertEq(IERC20(AEVUM_TUSD8).balanceOf(lpMerchant), 19_900_000); // 19.90 tUSD8
        assertEq(IERC20(AEVUM_TUSD8).balanceOf(feeRecipient), 100_000); // 0.10 tUSD8
    }
}
