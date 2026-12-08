// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {QoriPayEscrow} from "../src/QoriPayEscrow.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

contract QoriPayEscrowTest is Test {
    MockUSD8 internal token;
    QoriPayEscrow internal escrow;

    address internal owner = makeAddr("owner");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal lpMerchant = makeAddr("lpMerchant");
    address internal alice;
    uint256 internal alicePk;
    address internal bob = makeAddr("bob");

    uint16 internal constant FEE_BPS = 50; // 0.50%

    function setUp() public {
        (alice, alicePk) = makeAddrAndKey("alice");
        vm.warp(1_760_000_000);

        token = new MockUSD8();
        escrow = new QoriPayEscrow(IERC20(address(token)), feeRecipient, FEE_BPS, owner);

        token.mint(alice, 1_000_000_000); // 1,000 tUSD8
        token.mint(lpMerchant, 1_000_000_000); // 1,000 tUSD8

        vm.prank(lpMerchant);
        escrow.registerMerchant("La Paz & Santa Cruz Desk", "BOB QR Simple, ACH Bolivia");
        vm.prank(owner);
        escrow.setMerchantVerified(lpMerchant, true);
    }

    function _signReceiveWithAuth(
        uint256 signerPk,
        address signer,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 domainSep = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("tUSD8"),
                keccak256("2"),
                block.chainid,
                address(token)
            )
        );
        bytes32 typeHash = token.RECEIVE_WITH_AUTHORIZATION_TYPEHASH();
        bytes32 structHash =
            keccak256(abi.encode(typeHash, signer, address(escrow), value, validAfter, validBefore, nonce));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSep, structHash));
        (v, r, s) = vm.sign(signerPk, digest);
    }

    function test_RegisterAndVerifyMerchant() public view {
        QoriPayEscrow.MerchantProfile memory profile = escrow.getMerchant(lpMerchant);
        assertTrue(profile.registered);
        assertTrue(profile.verified);
        assertEq(profile.displayName, "La Paz & Santa Cruz Desk");
    }

    function test_OffRampOrder_StandardSettleWithFee() public {
        bytes32 orderId = keccak256("offramp-bob-1");
        uint256 amount = 100_000_000; // 100 tUSD8

        vm.startPrank(alice);
        token.approve(address(escrow), amount);
        escrow.createOrder(
            orderId,
            QoriPayEscrow.OrderParams({
                direction: QoriPayEscrow.Direction.TUSD8_TO_FIAT,
                merchant: lpMerchant,
                beneficiary: lpMerchant,
                amount: amount,
                fiatCurrency: bytes3("BOB"),
                fiatAmountCents: 69_600, // Bs 696.00
                ttlSeconds: 30 minutes,
                paymentRail: "QR Simple Bolivia"
            })
        );
        vm.stopPrank();

        assertEq(token.balanceOf(address(escrow)), amount);

        // LP submits simulated Bolivia QR Simple reference
        vm.prank(lpMerchant);
        escrow.submitFiatReference(orderId, "QR-BO-2026-998811");

        // Depositor (Alice) confirms she got her Bs and settles
        vm.prank(alice);
        escrow.confirmAndSettle(orderId);

        uint256 expectedFee = (amount * FEE_BPS) / 10_000; // 0.50 tUSD8
        assertEq(token.balanceOf(lpMerchant), 1_000_000_000 + (amount - expectedFee));
        assertEq(token.balanceOf(feeRecipient), expectedFee);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(escrow.totalVolume(), amount);
        assertEq(escrow.totalFeesCollected(), expectedFee);
    }

    function test_OnRampOrder_ReverseDirection_BsToTusd8() public {
        bytes32 orderId = keccak256("onramp-bob-1");
        uint256 amount = 50_000_000; // 50 tUSD8

        // LP locks tUSD8 in escrow designating Bob as beneficiary after Bs QR transfer
        vm.startPrank(lpMerchant);
        token.approve(address(escrow), amount);
        escrow.createOrder(
            orderId,
            QoriPayEscrow.OrderParams({
                direction: QoriPayEscrow.Direction.FIAT_TO_TUSD8,
                merchant: lpMerchant,
                beneficiary: bob,
                amount: amount,
                fiatCurrency: bytes3("BOB"),
                fiatAmountCents: 34_800, // Bs 348.00
                ttlSeconds: 30 minutes,
                paymentRail: "QR Simple Bolivia"
            })
        );
        vm.stopPrank();

        // Bob submits simulated Bolivia QR Simple receipt ID
        vm.prank(bob);
        escrow.submitFiatReference(orderId, "ACH-BO-000948120");

        // LP (depositor) confirms Bs arrived and releases tUSD8 to Bob
        vm.prank(lpMerchant);
        escrow.confirmAndSettle(orderId);

        uint256 expectedFee = (amount * FEE_BPS) / 10_000;
        assertEq(token.balanceOf(bob), amount - expectedFee);
        assertEq(token.balanceOf(feeRecipient), expectedFee);
    }

    function _gaslessOrderParams(uint256 amount) internal view returns (QoriPayEscrow.OrderParams memory) {
        return QoriPayEscrow.OrderParams({
            direction: QoriPayEscrow.Direction.TUSD8_TO_FIAT,
            merchant: lpMerchant,
            beneficiary: lpMerchant,
            amount: amount,
            fiatCurrency: bytes3("BOB"),
            fiatAmountCents: 17_400, // Bs 174.00
            ttlSeconds: 20 minutes,
            paymentRail: "ACH Bancario Bolivia"
        });
    }

    function test_GaslessOffRampOrderWithEIP3009() public {
        bytes32 orderId = keccak256("gasless-bob-1");
        uint256 amount = 25_000_000; // 25 tUSD8
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 1 hours;
        QoriPayEscrow.OrderParams memory params = _gaslessOrderParams(amount);

        QoriPayEscrow.AuthData memory auth;
        auth.validAfter = validAfter;
        auth.validBefore = validBefore;
        (auth.v, auth.r, auth.s) = _signReceiveWithAuth(
            alicePk, alice, amount, validAfter, validBefore, escrow.orderAuthorizationNonce(orderId, params)
        );

        // Anyone (relayer = bob) can submit Alice's signed authorization without Alice spending gas
        vm.prank(bob);
        escrow.createOrderWithAuthorization(orderId, alice, params, auth);

        assertEq(token.balanceOf(address(escrow)), amount);
        assertEq(escrow.getOrder(orderId).depositor, alice);
    }

    /// @dev Regression: a relayer / mempool observer must not be able to reuse Alice's signature
    ///      to lock her funds in an order whose merchant/beneficiary is the attacker.
    function test_GaslessOrder_RelayerCannotSwapMerchant() public {
        bytes32 orderId = keccak256("gasless-bob-frontrun");
        uint256 amount = 25_000_000;
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 1 hours;
        QoriPayEscrow.OrderParams memory params = _gaslessOrderParams(amount);

        QoriPayEscrow.AuthData memory auth;
        auth.validAfter = validAfter;
        auth.validBefore = validBefore;
        (auth.v, auth.r, auth.s) = _signReceiveWithAuth(
            alicePk, alice, amount, validAfter, validBefore, escrow.orderAuthorizationNonce(orderId, params)
        );

        QoriPayEscrow.OrderParams memory evil = params;
        evil.merchant = bob;
        evil.beneficiary = bob;

        vm.prank(bob);
        vm.expectRevert();
        escrow.createOrderWithAuthorization(orderId, alice, evil, auth);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_RefundOnExpiry_ZeroFee_EvenWhenPaused() public {
        bytes32 orderId = keccak256("refund-expired-bob-1");
        uint256 amount = 80_000_000;

        vm.startPrank(alice);
        token.approve(address(escrow), amount);
        escrow.createOrder(
            orderId,
            QoriPayEscrow.OrderParams({
                direction: QoriPayEscrow.Direction.TUSD8_TO_FIAT,
                merchant: lpMerchant,
                beneficiary: lpMerchant,
                amount: amount,
                fiatCurrency: bytes3("BOB"),
                fiatAmountCents: 55_680,
                ttlSeconds: 5 minutes,
                paymentRail: "QR Simple Bolivia"
            })
        );
        vm.stopPrank();

        // Cannot refund before expiry from depositor
        vm.prank(alice);
        vm.expectRevert();
        escrow.refundOrder(orderId);

        // Emergency pause does NOT block refunds
        vm.prank(owner);
        escrow.setPaused(true);

        vm.warp(block.timestamp + 5 minutes + 1);
        uint256 beforeBal = token.balanceOf(alice);
        vm.prank(alice);
        escrow.refundOrder(orderId);

        assertEq(token.balanceOf(alice), beforeBal + amount);
        assertEq(escrow.totalRefunds(), 1);
        assertEq(uint8(escrow.getOrder(orderId).status), uint8(QoriPayEscrow.OrderStatus.REFUNDED));
    }

    function _instantAuth(bytes32 orderId, uint256 amount, string memory memo)
        internal
        view
        returns (QoriPayEscrow.AuthData memory auth)
    {
        auth.validAfter = block.timestamp - 1;
        auth.validBefore = block.timestamp + 1 hours;
        bytes32 nonce =
            escrow.instantAuthorizationNonce(orderId, lpMerchant, amount, bytes3("BOB"), 27_840, memo);
        (auth.v, auth.r, auth.s) =
            _signReceiveWithAuth(alicePk, alice, amount, auth.validAfter, auth.validBefore, nonce);
    }

    function test_InstantCheckoutGaslessAndAtomicFeeSplit() public {
        bytes32 orderId = keccak256("stripe-api-bob-1");
        uint256 amount = 40_000_000; // 40 tUSD8
        string memory memo = "Factura Bolivia #1042";
        QoriPayEscrow.AuthData memory auth = _instantAuth(orderId, amount, memo);

        uint256 lpBefore = token.balanceOf(lpMerchant);
        vm.prank(bob); // Relayer submits
        escrow.instantCheckoutWithAuthorization(
            orderId, alice, lpMerchant, amount, bytes3("BOB"), 27_840, memo, auth
        );

        uint256 expectedFee = (amount * FEE_BPS) / 10_000;
        assertEq(token.balanceOf(lpMerchant), lpBefore + (amount - expectedFee));
        assertEq(token.balanceOf(feeRecipient), expectedFee);
        assertEq(escrow.totalInstantPayments(), 1);
    }

    /// @dev Regression: relayer cannot redirect a signed gasless checkout to its own merchant address.
    function test_InstantCheckoutGasless_RelayerCannotRedirectPayment() public {
        bytes32 orderId = keccak256("stripe-api-frontrun");
        uint256 amount = 40_000_000;
        string memory memo = "Factura Bolivia #1043";
        QoriPayEscrow.AuthData memory auth = _instantAuth(orderId, amount, memo);

        uint256 aliceBefore = token.balanceOf(alice);
        vm.prank(bob);
        vm.expectRevert();
        // attacker swaps merchant -> bob
        escrow.instantCheckoutWithAuthorization(
            orderId, alice, bob, amount, bytes3("BOB"), 27_840, memo, auth
        );
        assertEq(token.balanceOf(alice), aliceBefore);
        assertEq(token.balanceOf(bob), 0);
    }

    function test_CannotExceedMaxFeeCap() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(QoriPayEscrow.InvalidFeeBps.selector, 501));
        escrow.setFeeConfig(feeRecipient, 501);
    }
}
