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

    uint16 public constant MAX_FEE_BPS = 500; // Hard cap: 5.00%
    uint64 public constant MIN_TTL = 5 minutes;
    uint64 public constant MAX_TTL = 7 days;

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
