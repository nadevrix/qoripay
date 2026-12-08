// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {QoriPayEscrow} from "../src/QoriPayEscrow.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @notice Agent spending mandates: every limit must hold, and the owner must always be able to stop the agent.
contract MandatesTest is Test {
    MockUSD8 internal token;
    QoriPayEscrow internal escrow;

    address internal owner = makeAddr("owner");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal merchant = makeAddr("merchant"); // mandate owner: a Bolivian shop
    address internal agent = makeAddr("agent"); // the shop's payout bot
    address internal supplier = makeAddr("supplier"); // allow-listed payee
    address internal stranger = makeAddr("stranger"); // not allow-listed

    bytes32 internal constant MANDATE = keccak256("mandate-suppliers");
    uint256 internal constant PER_PAYMENT = 20_000_000; // 20 tUSD8
    uint256 internal constant DAILY = 50_000_000; // 50 tUSD8
    uint256 internal constant DEPOSIT = 120_000_000; // 120 tUSD8

    function setUp() public {
        vm.warp(1_760_000_000);
        token = new MockUSD8();
        escrow = new QoriPayEscrow(IERC20(address(token)), feeRecipient, 50, owner);
        token.mint(merchant, 1_000_000_000);

        address[] memory payees = new address[](1);
        payees[0] = supplier;

        vm.startPrank(merchant);
        token.approve(address(escrow), DEPOSIT);
        escrow.createMandate(
            MANDATE,
            QoriPayEscrow.MandateParams({
                agent: agent,
                maxPerPayment: PER_PAYMENT,
                dailyLimit: DAILY,
                ttlSeconds: 7 days,
                deposit: DEPOSIT,
                payees: payees
            })
        );
        vm.stopPrank();
    }

    function _pay(bytes32 paymentId, address payee, uint256 amount) internal {
        vm.prank(agent);
        escrow.agentPay(MANDATE, paymentId, payee, amount, "Proveedor harina");
    }

    function test_CreateMandate_LocksDepositAndStoresLimits() public view {
        QoriPayEscrow.Mandate memory m = escrow.getMandate(MANDATE);
        assertEq(m.owner, merchant);
        assertEq(m.agent, agent);
        assertEq(m.balance, DEPOSIT);
        assertEq(m.maxPerPayment, PER_PAYMENT);
        assertEq(m.dailyLimit, DAILY);
        assertEq(token.balanceOf(address(escrow)), DEPOSIT);
        assertEq(escrow.getMandatePayees(MANDATE).length, 1);
        assertEq(escrow.mandateSpendableNow(MANDATE), DAILY);
    }

    function test_AgentPay_WithinLimits_SplitsFee() public {
        _pay(keccak256("p1"), supplier, 15_000_000);

        uint256 fee = (15_000_000 * 50) / 10_000;
        assertEq(token.balanceOf(supplier), 15_000_000 - fee);
        assertEq(token.balanceOf(feeRecipient), fee);
        QoriPayEscrow.Mandate memory m = escrow.getMandate(MANDATE);
        assertEq(m.balance, DEPOSIT - 15_000_000);
        assertEq(m.spentInWindow, 15_000_000);
        // Recorded like any checkout so /api/v1/payments/:id can report it.
        assertEq(escrow.getInstantPayment(keccak256("p1")).merchant, supplier);
    }

    function test_AgentPay_RevertsAbovePerPaymentCap() public {
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                QoriPayEscrow.ExceedsPerPaymentLimit.selector, PER_PAYMENT + 1, PER_PAYMENT
            )
        );
        escrow.agentPay(MANDATE, keccak256("big"), supplier, PER_PAYMENT + 1, "");
    }

    function test_AgentPay_DailyLimitBlocksThenResetsAfterWindow() public {
        _pay(keccak256("d1"), supplier, 20_000_000);
        _pay(keccak256("d2"), supplier, 20_000_000);

        // 40 of 50 spent: a 20 payment must be blocked with the exact remaining amount.
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(QoriPayEscrow.ExceedsDailyLimit.selector, 20_000_000, 10_000_000)
        );
        escrow.agentPay(MANDATE, keccak256("d3"), supplier, 20_000_000, "");

        vm.warp(block.timestamp + 1 days);
        _pay(keccak256("d3"), supplier, 20_000_000);
        assertEq(escrow.getMandate(MANDATE).spentInWindow, 20_000_000);
    }

    function test_AgentPay_RevertsForPayeeOutsideAllowlist() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(QoriPayEscrow.PayeeNotAllowed.selector, stranger));
        escrow.agentPay(MANDATE, keccak256("x"), stranger, 1_000_000, "");
    }

    function test_AgentPay_OnlyAgentCanSpend() public {
        vm.prank(stranger);
        vm.expectRevert(QoriPayEscrow.NotMandateAgent.selector);
        escrow.agentPay(MANDATE, keccak256("x"), supplier, 1_000_000, "");

        // Not even the owner can spend through the agent path.
        vm.prank(merchant);
        vm.expectRevert(QoriPayEscrow.NotMandateAgent.selector);
        escrow.agentPay(MANDATE, keccak256("x"), supplier, 1_000_000, "");
    }

    function test_AgentPay_RevertsAfterExpiry() public {
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(QoriPayEscrow.MandateInactive.selector, MANDATE));
        escrow.agentPay(MANDATE, keccak256("late"), supplier, 1_000_000, "");
    }

    function test_AgentPay_RevertsWhenBudgetExhausted() public {
        // 120 deposited, 50/day: 40 on day 1, 40 on day 2, 35 on day 3 leaves 5.
        _pay(keccak256("b1"), supplier, 20_000_000);
        _pay(keccak256("b2"), supplier, 20_000_000);
        vm.warp(block.timestamp + 1 days);
        _pay(keccak256("b3"), supplier, 20_000_000);
        _pay(keccak256("b4"), supplier, 20_000_000);
        vm.warp(block.timestamp + 1 days);
        _pay(keccak256("b5"), supplier, 20_000_000);
        _pay(keccak256("b6"), supplier, 15_000_000);

        // The window still allows 15, but only 5 tUSD8 of budget remain.
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(QoriPayEscrow.InsufficientMandateBalance.selector, 10_000_000, 5_000_000)
        );
        escrow.agentPay(MANDATE, keccak256("b7"), supplier, 10_000_000, "");
    }

    function test_Revoke_RefundsUnspentAndStopsAgent_EvenWhenPaused() public {
        _pay(keccak256("r1"), supplier, 10_000_000);

        vm.prank(owner);
        escrow.setPaused(true);

        uint256 before = token.balanceOf(merchant);
        vm.prank(merchant);
        escrow.revokeMandate(MANDATE);
        assertEq(token.balanceOf(merchant), before + DEPOSIT - 10_000_000);
        assertEq(escrow.mandateSpendableNow(MANDATE), 0);

        vm.prank(owner);
        escrow.setPaused(false);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(QoriPayEscrow.MandateInactive.selector, MANDATE));
        escrow.agentPay(MANDATE, keccak256("r2"), supplier, 1_000_000, "");
    }

    function test_Revoke_OnlyOwner() public {
        vm.prank(agent);
        vm.expectRevert(QoriPayEscrow.NotMandateOwner.selector);
        escrow.revokeMandate(MANDATE);
    }

    function test_Pause_HaltsAgentSpending() public {
        vm.prank(owner);
        escrow.setPaused(true);
        vm.prank(agent);
        vm.expectRevert(QoriPayEscrow.ContractPaused.selector);
        escrow.agentPay(MANDATE, keccak256("p"), supplier, 1_000_000, "");
    }

    function test_CreateMandate_RejectsUnsafeParams() public {
        address[] memory none = new address[](0);
        vm.startPrank(merchant);

        // Empty allowlist: least privilege requires naming the payees.
        vm.expectRevert(QoriPayEscrow.InvalidMandateParams.selector);
        escrow.createMandate(keccak256("m2"), _params(agent, 10, 20, 1 days, none));

        address[] memory payees = new address[](1);
        payees[0] = supplier;

        // Agent cannot be the owner itself.
        vm.expectRevert(QoriPayEscrow.InvalidMandateParams.selector);
        escrow.createMandate(keccak256("m3"), _params(merchant, 10, 20, 1 days, payees));

        // Daily limit below the per-payment cap is incoherent.
        vm.expectRevert(QoriPayEscrow.InvalidMandateParams.selector);
        escrow.createMandate(keccak256("m4"), _params(agent, 20, 10, 1 days, payees));

        // Mandates must expire within 30 days.
        vm.expectRevert(abi.encodeWithSelector(QoriPayEscrow.InvalidTtl.selector, uint64(31 days)));
        escrow.createMandate(keccak256("m5"), _params(agent, 10, 20, 31 days, payees));

        vm.stopPrank();
    }

    function test_FundMandate_TopsUpBalance() public {
        vm.startPrank(merchant);
        token.approve(address(escrow), 30_000_000);
        escrow.fundMandate(MANDATE, 30_000_000);
        vm.stopPrank();
        assertEq(escrow.getMandate(MANDATE).balance, DEPOSIT + 30_000_000);
    }

    function _params(address agent_, uint256 perPayment, uint256 daily, uint64 ttl, address[] memory payees)
        internal
        pure
        returns (QoriPayEscrow.MandateParams memory)
    {
        return QoriPayEscrow.MandateParams({
            agent: agent_,
            maxPerPayment: perPayment,
            dailyLimit: daily,
            ttlSeconds: ttl,
            deposit: 0,
            payees: payees
        });
    }
}
