// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Minimal EIP-3009 interface implemented by tUSD8 on QDay Aevum Testnet.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title QoriPayEscrow
/// @notice Bidirectional tUSD8 escrow & instant API checkout rails on QDay Aevum Testnet.
/// @dev Designed for Shanghai EVM compatibility (no transient storage / MCOPY opcodes).
///      Supports:
///      1. Bidirectional FX escrow orders (tUSD8 <-> BOB / Bs.) with expiry & zero-fee refunds.
///      2. Instant API checkout with atomic platform fee splitting.
///      3. Gasless buyer/depositor authorization via EIP-3009 `receiveWithAuthorization`.
///      4. On-chain Confirmation of Payee merchant/LP registry.
///      5. Agent spending mandates: pre-funded budgets an agent key can spend on allow-listed payees,
///         bounded by per-payment and rolling 24h limits, an expiry, and instant owner revocation.
contract QoriPayEscrow is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Direction {
        TUSD8_TO_FIAT,
        FIAT_TO_TUSD8
    }

    enum OrderStatus {
        NONE,
        LOCKED,
        PROOF_SUBMITTED,
        COMPLETED,
        REFUNDED
    }

    struct MerchantProfile {
        bool registered;
        bool verified;
        string displayName;
        string supportedRails;
        uint64 completedCount;
        uint64 refundedCount;
    }

    struct OrderParams {
        Direction direction;
        address merchant;
        address beneficiary;
        uint256 amount;
        bytes3 fiatCurrency;
        uint256 fiatAmountCents;
        uint64 ttlSeconds;
        string paymentRail;
    }

    struct AuthData {
        uint256 validAfter;
        uint256 validBefore;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    struct Order {
        bytes32 orderId;
        Direction direction;
        OrderStatus status;
        address depositor;
        address beneficiary;
        address merchant;
        uint256 amount;
        uint256 feeAmount;
        bytes3 fiatCurrency;
        uint256 fiatAmountCents;
        uint64 createdAt;
        uint64 expiresAt;
        string paymentRail;
        string fiatReference;
    }

    struct InstantPayment {
        address payer;
        address merchant;
        uint256 grossAmount;
        uint256 feeAmount;
        bytes3 fiatCurrency;
        uint256 fiatAmountCents;
        uint64 paidAt;
        string memo;
    }

    /// @notice A pre-funded budget that one agent key may spend on allow-listed payees.
    struct Mandate {
        address owner;
        address agent;
        uint64 expiresAt;
        uint64 windowStart;
        bool revoked;
        uint256 maxPerPayment;
        uint256 dailyLimit;
        uint256 spentInWindow;
        uint256 balance;
        uint256 totalSpent;
    }

    struct MandateParams {
        address agent;
        uint256 maxPerPayment;
        uint256 dailyLimit;
        uint64 ttlSeconds;
        uint256 deposit;
        address[] payees;
    }

    uint16 public constant MAX_FEE_BPS = 500; // Hard cap: 5.00%
    uint64 public constant MIN_TTL = 5 minutes;
    uint64 public constant MAX_TTL = 7 days;
    uint64 public constant MAX_MANDATE_TTL = 30 days;
    uint256 public constant MAX_MANDATE_PAYEES = 10;
    uint64 public constant MANDATE_WINDOW = 1 days;

    IERC20 public immutable token;
    address public feeRecipient;
    uint16 public feeBps;
    bool public paused;

    uint256 public totalVolume;
    uint256 public totalFeesCollected;
    uint256 public totalOrders;
    uint256 public totalRefunds;
    uint256 public totalInstantPayments;

    mapping(address merchant => MerchantProfile) private _merchants;
    mapping(bytes32 orderId => Order) private _orders;
    mapping(bytes32 orderId => InstantPayment) private _instantPayments;
    mapping(bytes32 mandateId => Mandate) private _mandates;
    mapping(bytes32 mandateId => mapping(address payee => bool)) private _mandatePayeeAllowed;
    mapping(bytes32 mandateId => address[]) private _mandatePayees;

    event MerchantRegistered(address indexed merchant, string displayName, string supportedRails);
    event MerchantVerified(address indexed merchant, bool verified);
    event FeeUpdated(address indexed feeRecipient, uint16 feeBps);
    event PausedStateChanged(bool paused);

    event OrderCreated(
        bytes32 indexed orderId,
        Direction indexed direction,
        address indexed depositor,
        address beneficiary,
        address merchant,
        uint256 amount,
        uint256 feeAmount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        uint64 expiresAt,
        string paymentRail
    );
    event FiatReferenceSubmitted(bytes32 indexed orderId, address indexed submittedBy, string fiatReference);
    event OrderSettled(
        bytes32 indexed orderId, address indexed beneficiary, uint256 netAmount, uint256 feeAmount
    );
    event OrderRefunded(bytes32 indexed orderId, address indexed depositor, uint256 refundAmount);

    event InstantPaid(
        bytes32 indexed orderId,
        address indexed payer,
        address indexed merchant,
        uint256 grossAmount,
        uint256 feeAmount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        string memo
    );

    event MandateCreated(
        bytes32 indexed mandateId,
        address indexed owner,
        address indexed agent,
        uint256 maxPerPayment,
        uint256 dailyLimit,
        uint64 expiresAt
    );
    event MandateFunded(bytes32 indexed mandateId, uint256 amount, uint256 balance);
    event MandateRevoked(bytes32 indexed mandateId, uint256 refunded);
    event AgentPaid(
        bytes32 indexed mandateId,
        bytes32 indexed paymentId,
        address indexed payee,
        uint256 amount,
        uint256 feeAmount,
        uint256 spentInWindow
    );

    error ZeroAddress();
    error ZeroAmount();
    error ContractPaused();
    error InvalidFeeBps(uint16 feeBps);
    error InvalidTtl(uint64 ttlSeconds);
    error InvalidTextLength();
    error OrderAlreadyExists(bytes32 orderId);
    error OrderNotFound(bytes32 orderId);
    error InvalidOrderStatus(OrderStatus status);
    error UnauthorizedAction();
    error OrderNotExpiredYet(uint64 expiresAt);
    error OrderExpired(uint64 expiresAt);
    error InstantPaymentAlreadyPaid(bytes32 orderId);
    error InvalidMandateParams();
    error MandateAlreadyExists(bytes32 mandateId);
    error MandateNotFound(bytes32 mandateId);
    error MandateInactive(bytes32 mandateId);
    error NotMandateOwner();
    error NotMandateAgent();
    error PayeeNotAllowed(address payee);
    error ExceedsPerPaymentLimit(uint256 amount, uint256 limit);
    error ExceedsDailyLimit(uint256 amount, uint256 remaining);
    error InsufficientMandateBalance(uint256 amount, uint256 balance);

    modifier whenNotPaused() {
        if (paused) revert ContractPaused();
        _;
    }

    constructor(IERC20 token_, address feeRecipient_, uint16 feeBps_, address initialOwner_)
        Ownable(initialOwner_)
    {
        if (address(token_) == address(0) || feeRecipient_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert InvalidFeeBps(feeBps_);
        token = token_;
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
        emit FeeUpdated(feeRecipient_, feeBps_);
    }

    /// @notice Register or update a merchant / LP profile for Confirmation of Payee.
    function registerMerchant(string calldata displayName, string calldata supportedRails) external {
        uint256 nameLen = bytes(displayName).length;
        uint256 railsLen = bytes(supportedRails).length;
        if (nameLen == 0 || nameLen > 64 || railsLen == 0 || railsLen > 64) revert InvalidTextLength();

        MerchantProfile storage profile = _merchants[msg.sender];
        profile.registered = true;
        profile.displayName = displayName;
        profile.supportedRails = supportedRails;

        emit MerchantRegistered(msg.sender, displayName, supportedRails);
    }

    /// @notice Mark a registered merchant/LP as verified (admin / guardian).
    function setMerchantVerified(address merchant, bool verified) external onlyOwner {
        if (merchant == address(0)) revert ZeroAddress();
        MerchantProfile storage profile = _merchants[merchant];
        if (!profile.registered) {
            profile.registered = true;
        }
        profile.verified = verified;
        emit MerchantVerified(merchant, verified);
    }

    /// @notice Update fee configuration (bounded by immutable MAX_FEE_BPS = 5%).
    function setFeeConfig(address feeRecipient_, uint16 feeBps_) external onlyOwner {
        if (feeRecipient_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert InvalidFeeBps(feeBps_);
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
        emit FeeUpdated(feeRecipient_, feeBps_);
    }

    /// @notice Emergency kill switch: halts new orders/checkouts while always allowing refunds.
    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedStateChanged(paused_);
    }

    /// @notice Create a bidirectional escrow order using standard ERC-20 allowance (`approve` + call).
    function createOrder(bytes32 orderId, OrderParams calldata params) external nonReentrant whenNotPaused {
        _createOrder(orderId, msg.sender, params);
        token.safeTransferFrom(msg.sender, address(this), params.amount);
    }

    /// @notice Create a bidirectional escrow order gaslessly via EIP-3009 `receiveWithAuthorization`.
    function createOrderWithAuthorization(
        bytes32 orderId,
        address from,
        OrderParams calldata params,
        AuthData calldata auth
    ) external nonReentrant whenNotPaused {
        _createOrder(orderId, from, params);
        _pullWithAuth(orderAuthorizationNonce(orderId, params), from, params.amount, auth);
    }

    /// @notice Record a simulated Bolivian QR Simple / ACH / mobile-wallet payment reference on-chain for auditability.
    function submitFiatReference(bytes32 orderId, string calldata fiatReference) external {
        Order storage order = _orders[orderId];
        if (order.status == OrderStatus.NONE) revert OrderNotFound(orderId);
        if (order.status != OrderStatus.LOCKED) revert InvalidOrderStatus(order.status);
        if (block.timestamp > order.expiresAt) revert OrderExpired(order.expiresAt);
        if (msg.sender != order.depositor && msg.sender != order.beneficiary && msg.sender != order.merchant)
        {
            revert UnauthorizedAction();
        }
        uint256 refLen = bytes(fiatReference).length;
        if (refLen == 0 || refLen > 96) revert InvalidTextLength();

        order.fiatReference = fiatReference;
        order.status = OrderStatus.PROOF_SUBMITTED;

        emit FiatReferenceSubmitted(orderId, msg.sender, fiatReference);
    }

    /// @notice Confirm fiat receipt and release escrowed tUSD8 minus platform fee to beneficiary.
    /// @dev Only the depositor (who funded the escrow) or the owner (dispute arbitrator) can settle.
    function confirmAndSettle(bytes32 orderId) external nonReentrant {
        Order storage order = _orders[orderId];
        if (order.status == OrderStatus.NONE) revert OrderNotFound(orderId);
        if (order.status != OrderStatus.LOCKED && order.status != OrderStatus.PROOF_SUBMITTED) {
            revert InvalidOrderStatus(order.status);
        }
        if (msg.sender != order.depositor && msg.sender != owner()) {
            revert UnauthorizedAction();
        }

        order.status = OrderStatus.COMPLETED;
        uint256 fee = order.feeAmount;
        uint256 netAmount = order.amount - fee;

        totalVolume += order.amount;
        totalFeesCollected += fee;
        _merchants[order.merchant].completedCount += 1;

        token.safeTransfer(order.beneficiary, netAmount);
        if (fee > 0) {
            token.safeTransfer(feeRecipient, fee);
        }

        emit OrderSettled(orderId, order.beneficiary, netAmount, fee);
    }

    /// @notice Refund 100% of escrowed tUSD8 back to depositor (zero fee).
    /// @dev Always callable even when paused. Beneficiary or owner can refund anytime before settlement;
    ///      anyone can trigger refund once `expiresAt` passes while no fiat reference was submitted.
    function refundOrder(bytes32 orderId) external nonReentrant {
        Order storage order = _orders[orderId];
        if (order.status == OrderStatus.NONE) revert OrderNotFound(orderId);
        if (order.status != OrderStatus.LOCKED && order.status != OrderStatus.PROOF_SUBMITTED) {
            revert InvalidOrderStatus(order.status);
        }

        bool isBeneficiaryOrOwner = (msg.sender == order.beneficiary || msg.sender == owner());
        bool isExpiredWithoutProof = (order.status == OrderStatus.LOCKED && block.timestamp > order.expiresAt);

        if (!isBeneficiaryOrOwner && !isExpiredWithoutProof) {
            if (order.status == OrderStatus.LOCKED) revert OrderNotExpiredYet(order.expiresAt);
            revert UnauthorizedAction();
        }

        order.status = OrderStatus.REFUNDED;
        totalRefunds += 1;
        _merchants[order.merchant].refundedCount += 1;

        token.safeTransfer(order.depositor, order.amount);
        emit OrderRefunded(orderId, order.depositor, order.amount);
    }

    /// @notice Instant Stripe-style merchant payment (standard approve + call) with atomic fee split.
    function instantCheckout(
        bytes32 orderId,
        address merchant,
        uint256 amount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        string calldata memo
    ) external nonReentrant whenNotPaused {
        uint256 fee = _recordInstant(
            orderId, msg.sender, merchant, amount, fiatCurrency, fiatAmountCents, memo
        );
        uint256 net = amount - fee;
        token.safeTransferFrom(msg.sender, merchant, net);
        if (fee > 0) {
            token.safeTransferFrom(msg.sender, feeRecipient, fee);
        }
    }

    /// @notice Instant Stripe-style merchant payment without buyer gas via EIP-3009 authorization.
    function instantCheckoutWithAuthorization(
        bytes32 orderId,
        address from,
        address merchant,
        uint256 amount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        string calldata memo,
        AuthData calldata auth
    ) external nonReentrant whenNotPaused {
        uint256 fee = _recordInstant(orderId, from, merchant, amount, fiatCurrency, fiatAmountCents, memo);
        _pullWithAuth(
            instantAuthorizationNonce(orderId, merchant, amount, fiatCurrency, fiatAmountCents, memo),
            from,
            amount,
            auth
        );
        token.safeTransfer(merchant, amount - fee);
        if (fee > 0) {
            token.safeTransfer(feeRecipient, fee);
        }
    }

    function _pullWithAuth(bytes32 nonce, address from, uint256 amount, AuthData calldata auth) private {
        IERC3009(address(token))
            .receiveWithAuthorization(
                from, address(this), amount, auth.validAfter, auth.validBefore, nonce, auth.v, auth.r, auth.s
            );
    }

    /// @notice EIP-3009 nonce for `createOrderWithAuthorization`.
    /// @dev Binds the signature to this contract, `orderId` AND every order parameter (merchant, beneficiary,
    ///      direction, amount, currency, TTL, rail). A relayer or mempool observer therefore cannot replay the
    ///      signed authorization with a different merchant/beneficiary: any change yields a different nonce and
    ///      the tUSD8 signature check fails.
    function orderAuthorizationNonce(bytes32 orderId, OrderParams calldata params)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(address(this), "ORDER", orderId, keccak256(abi.encode(params))));
    }

    /// @notice EIP-3009 nonce for `instantCheckoutWithAuthorization`, bound to the full checkout intent.
    function instantAuthorizationNonce(
        bytes32 orderId,
        address merchant,
        uint256 amount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        string calldata memo
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                address(this),
                "INSTANT",
                orderId,
                merchant,
                amount,
                fiatCurrency,
                fiatAmountCents,
                keccak256(bytes(memo))
            )
        );
    }

    // ---------------------------------------------------------------------
    // Agent spending mandates
    // ---------------------------------------------------------------------

    /// @notice Create a mandate: lock `deposit` tUSD8 that `agent` may spend on `payees`
    ///         within `maxPerPayment` per payment and `dailyLimit` per rolling 24h window.
    /// @dev Least privilege by construction: a non-empty payee allowlist is mandatory, the agent can never
    ///      be the owner, the mandate always expires (max 30 days) and the owner can revoke at any time.
    function createMandate(bytes32 mandateId, MandateParams calldata p) external nonReentrant whenNotPaused {
        if (mandateId == bytes32(0) || _mandates[mandateId].owner != address(0)) {
            revert MandateAlreadyExists(mandateId);
        }
        if (p.agent == address(0) || p.agent == msg.sender) revert InvalidMandateParams();
        if (p.maxPerPayment == 0 || p.dailyLimit < p.maxPerPayment) revert InvalidMandateParams();
        if (p.ttlSeconds < MIN_TTL || p.ttlSeconds > MAX_MANDATE_TTL) revert InvalidTtl(p.ttlSeconds);
        uint256 payeeCount = p.payees.length;
        if (payeeCount == 0 || payeeCount > MAX_MANDATE_PAYEES) revert InvalidMandateParams();

        Mandate storage m = _mandates[mandateId];
        m.owner = msg.sender;
        m.agent = p.agent;
        m.maxPerPayment = p.maxPerPayment;
        m.dailyLimit = p.dailyLimit;
        m.expiresAt = uint64(block.timestamp) + p.ttlSeconds;
        m.windowStart = uint64(block.timestamp);

        for (uint256 i; i < payeeCount; ++i) {
            address payee = p.payees[i];
            if (payee == address(0)) revert ZeroAddress();
            if (!_mandatePayeeAllowed[mandateId][payee]) {
                _mandatePayeeAllowed[mandateId][payee] = true;
                _mandatePayees[mandateId].push(payee);
            }
        }

        emit MandateCreated(mandateId, msg.sender, p.agent, p.maxPerPayment, p.dailyLimit, m.expiresAt);

        if (p.deposit > 0) {
            m.balance = p.deposit;
            emit MandateFunded(mandateId, p.deposit, p.deposit);
            token.safeTransferFrom(msg.sender, address(this), p.deposit);
        }
    }

    /// @notice Top up an active mandate. Only the owner can add funds.
    function fundMandate(bytes32 mandateId, uint256 amount) external nonReentrant whenNotPaused {
        Mandate storage m = _mandates[mandateId];
        if (m.owner == address(0)) revert MandateNotFound(mandateId);
        if (msg.sender != m.owner) revert NotMandateOwner();
        if (m.revoked || block.timestamp > m.expiresAt) revert MandateInactive(mandateId);
        if (amount == 0) revert ZeroAmount();

        m.balance += amount;
        emit MandateFunded(mandateId, amount, m.balance);
        token.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Instantly revoke a mandate and return its unspent balance to the owner.
    /// @dev Works while paused and after expiry, so an owner can always recover unspent funds.
    function revokeMandate(bytes32 mandateId) external nonReentrant {
        Mandate storage m = _mandates[mandateId];
        if (m.owner == address(0)) revert MandateNotFound(mandateId);
        if (msg.sender != m.owner) revert NotMandateOwner();
        if (m.revoked) revert MandateInactive(mandateId);

        m.revoked = true;
        uint256 refund = m.balance;
        m.balance = 0;

        emit MandateRevoked(mandateId, refund);
        if (refund > 0) {
            token.safeTransfer(m.owner, refund);
        }
    }

    /// @notice Agent pays an allow-listed payee from the mandate budget, with the protocol fee split atomically.
    /// @dev Checks run cheapest-first and every limit violation reverts with a typed error, so an agent (or the
    ///      UI) can pre-flight a payment with `eth_call` and show exactly which rule blocked it.
    function agentPay(
        bytes32 mandateId,
        bytes32 paymentId,
        address payee,
        uint256 amount,
        string calldata memo
    ) external nonReentrant whenNotPaused {
        Mandate storage m = _mandates[mandateId];
        if (m.owner == address(0)) revert MandateNotFound(mandateId);
        if (msg.sender != m.agent) revert NotMandateAgent();
        if (m.revoked || block.timestamp > m.expiresAt) revert MandateInactive(mandateId);
        if (!_mandatePayeeAllowed[mandateId][payee]) revert PayeeNotAllowed(payee);
        if (amount > m.maxPerPayment) revert ExceedsPerPaymentLimit(amount, m.maxPerPayment);

        if (block.timestamp >= m.windowStart + MANDATE_WINDOW) {
            m.windowStart = uint64(block.timestamp);
            m.spentInWindow = 0;
        }
        uint256 remaining = m.dailyLimit - m.spentInWindow;
        if (amount > remaining) revert ExceedsDailyLimit(amount, remaining);
        if (amount > m.balance) revert InsufficientMandateBalance(amount, m.balance);

        m.spentInWindow += amount;
        m.balance -= amount;
        m.totalSpent += amount;

        uint256 fee = _recordInstant(paymentId, m.owner, payee, amount, bytes3("USD"), 0, memo);
        emit AgentPaid(mandateId, paymentId, payee, amount, fee, m.spentInWindow);

        token.safeTransfer(payee, amount - fee);
        if (fee > 0) {
            token.safeTransfer(feeRecipient, fee);
        }
    }

    function getMandate(bytes32 mandateId) external view returns (Mandate memory) {
        return _mandates[mandateId];
    }

    function getMandatePayees(bytes32 mandateId) external view returns (address[] memory) {
        return _mandatePayees[mandateId];
    }

    /// @notice How much the agent can still spend right now (min of window allowance and balance).
    function mandateSpendableNow(bytes32 mandateId) external view returns (uint256) {
        Mandate storage m = _mandates[mandateId];
        if (m.owner == address(0) || m.revoked || block.timestamp > m.expiresAt) return 0;
        uint256 spent = block.timestamp >= m.windowStart + MANDATE_WINDOW ? 0 : m.spentInWindow;
        uint256 windowLeft = m.dailyLimit - spent;
        return windowLeft < m.balance ? windowLeft : m.balance;
    }

    function getOrder(bytes32 orderId) external view returns (Order memory) {
        return _orders[orderId];
    }

    function getMerchant(address merchant) external view returns (MerchantProfile memory) {
        return _merchants[merchant];
    }

    function getInstantPayment(bytes32 orderId) external view returns (InstantPayment memory) {
        return _instantPayments[orderId];
    }

    function computeFee(uint256 amount) public view returns (uint256) {
        return (amount * feeBps) / 10_000;
    }

    function _createOrder(bytes32 orderId, address depositor, OrderParams calldata params) private {
        if (orderId == bytes32(0)) revert OrderNotFound(orderId);
        if (_orders[orderId].status != OrderStatus.NONE) revert OrderAlreadyExists(orderId);
        if (depositor == address(0) || params.merchant == address(0)) revert ZeroAddress();
        if (params.amount == 0) revert ZeroAmount();
        if (params.ttlSeconds < MIN_TTL || params.ttlSeconds > MAX_TTL) {
            revert InvalidTtl(params.ttlSeconds);
        }
        if (bytes(params.paymentRail).length == 0 || bytes(params.paymentRail).length > 48) {
            revert InvalidTextLength();
        }

        Order storage o = _orders[orderId];
        o.orderId = orderId;
        o.direction = params.direction;
        o.status = OrderStatus.LOCKED;
        o.depositor = depositor;
        o.beneficiary = params.direction == Direction.TUSD8_TO_FIAT ? params.merchant : params.beneficiary;
        if (o.beneficiary == address(0)) revert ZeroAddress();
        o.merchant = params.merchant;
        o.amount = params.amount;
        o.feeAmount = computeFee(params.amount);
        o.fiatCurrency = params.fiatCurrency;
        o.fiatAmountCents = params.fiatAmountCents;
        o.createdAt = uint64(block.timestamp);
        o.expiresAt = uint64(block.timestamp) + params.ttlSeconds;
        o.paymentRail = params.paymentRail;

        totalOrders += 1;

        emit OrderCreated(
            orderId,
            o.direction,
            depositor,
            o.beneficiary,
            o.merchant,
            o.amount,
            o.feeAmount,
            o.fiatCurrency,
            o.fiatAmountCents,
            o.expiresAt,
            params.paymentRail
        );
    }

    function _recordInstant(
        bytes32 orderId,
        address payer,
        address merchant,
        uint256 amount,
        bytes3 fiatCurrency,
        uint256 fiatAmountCents,
        string calldata memo
    ) private returns (uint256 fee) {
        if (orderId == bytes32(0) || payer == address(0) || merchant == address(0)) {
            revert ZeroAddress();
        }
        if (_instantPayments[orderId].payer != address(0)) revert InstantPaymentAlreadyPaid(orderId);
        if (amount == 0) revert ZeroAmount();
        if (bytes(memo).length > 96) revert InvalidTextLength();

        fee = computeFee(amount);
        _instantPayments[orderId] = InstantPayment({
            payer: payer,
            merchant: merchant,
            grossAmount: amount,
            feeAmount: fee,
            fiatCurrency: fiatCurrency,
            fiatAmountCents: fiatAmountCents,
            paidAt: uint64(block.timestamp),
            memo: memo
        });

        totalInstantPayments += 1;
        totalVolume += amount;
        totalFeesCollected += fee;
        _merchants[merchant].completedCount += 1;

        emit InstantPaid(orderId, payer, merchant, amount, fee, fiatCurrency, fiatAmountCents, memo);
    }
}
