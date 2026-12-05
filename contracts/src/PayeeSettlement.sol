// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {EnsAddrReader, IEnsV2Registry} from "src/lib/EnsAddrReader.sol";
import {ISwapRouter02} from "src/interfaces/ISwapRouter02.sol";

contract PayeeSettlement is EIP712, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    struct Approval {
        bytes32 invoiceId;
        bytes vendorName;
        address recipient;
        address token;
        uint256 amount;
        uint64 expiry;
        address payer;
    }

    struct SwapApproval {
        Approval payment;
        address tokenIn;
        uint256 maxAmountIn;
        uint24 fee;
    }

    bytes internal constant APPROVAL_TYPE =
        "Approval(bytes32 invoiceId,bytes vendorName,address recipient,address token,uint256 amount,uint64 expiry,address payer)";
    bytes32 public constant APPROVAL_TYPEHASH = keccak256(APPROVAL_TYPE);
    bytes32 public constant SWAP_APPROVAL_TYPEHASH = keccak256(
        abi.encodePacked("SwapApproval(Approval payment,address tokenIn,uint256 maxAmountIn,uint24 fee)", APPROVAL_TYPE)
    );

    IEnsV2Registry public immutable i_root;
    ISwapRouter02 public immutable i_swapRouter;

    mapping(address payer => address approver) public s_approverOf;
    mapping(address payer => mapping(bytes32 invoiceId => bool)) public s_paid;

    event ApproverSet(address indexed payer, address indexed approver);
    event Settled(
        address indexed payer,
        bytes32 indexed invoiceId,
        address indexed recipient,
        bytes vendorName,
        address token,
        uint256 amount
    );
    event SwappedIn(address indexed payer, bytes32 indexed invoiceId, address tokenIn, uint256 amountIn);

    error PayeeSettlement__Expired(uint64 expiry);
    error PayeeSettlement__AlreadyPaid(bytes32 invoiceId);
    error PayeeSettlement__BadSignature();
    error PayeeSettlement__NoRecord(bytes vendorName, bytes reason);
    error PayeeSettlement__AddressChanged(address approved, address current);
    error PayeeSettlement__SameToken(address token);
    error PayeeSettlement__ShortDelivery(uint256 expected, uint256 received);

    constructor(IEnsV2Registry root, ISwapRouter02 swapRouter) EIP712("PayeeSettlement", "1") {
        i_root = root;
        i_swapRouter = swapRouter;
    }

    function setApprover(address approver) external {
        s_approverOf[msg.sender] = approver;
        emit ApproverSet(msg.sender, approver);
    }

    function settle(Approval calldata a, bytes calldata signature) external nonReentrant {
        _authorise(a, approvalDigest(a), signature);

        s_paid[a.payer][a.invoiceId] = true;
        emit Settled(a.payer, a.invoiceId, a.recipient, a.vendorName, a.token, a.amount);
        IERC20(a.token).safeTransferFrom(a.payer, a.recipient, a.amount);
    }

    function settleWithSwap(SwapApproval calldata s, bytes calldata signature) external nonReentrant {
        Approval calldata a = s.payment;
        if (s.tokenIn == a.token) revert PayeeSettlement__SameToken(a.token);
        _authorise(a, swapApprovalDigest(s), signature);

        s_paid[a.payer][a.invoiceId] = true;
        emit Settled(a.payer, a.invoiceId, a.recipient, a.vendorName, a.token, a.amount);

        IERC20 tokenIn = IERC20(s.tokenIn);
        tokenIn.safeTransferFrom(a.payer, address(this), s.maxAmountIn);
        tokenIn.forceApprove(address(i_swapRouter), s.maxAmountIn);

        uint256 before = IERC20(a.token).balanceOf(a.recipient);
        uint256 amountIn = i_swapRouter.exactOutputSingle(
            ISwapRouter02.ExactOutputSingleParams({
                tokenIn: s.tokenIn,
                tokenOut: a.token,
                fee: s.fee,
                recipient: a.recipient,
                amountOut: a.amount,
                amountInMaximum: s.maxAmountIn,
                sqrtPriceLimitX96: 0
            })
        );
        uint256 received = IERC20(a.token).balanceOf(a.recipient) - before;
        if (received < a.amount) revert PayeeSettlement__ShortDelivery(a.amount, received);

        tokenIn.forceApprove(address(i_swapRouter), 0);
        emit SwappedIn(a.payer, a.invoiceId, s.tokenIn, amountIn);
        if (amountIn < s.maxAmountIn) tokenIn.safeTransfer(a.payer, s.maxAmountIn - amountIn);
    }

    function approvalDigest(Approval calldata a) public view returns (bytes32 digest) {
        digest = _hashTypedDataV4(_hashApproval(a));
    }

    function swapApprovalDigest(SwapApproval calldata s) public view returns (bytes32 digest) {
        digest = _hashTypedDataV4(
            keccak256(abi.encode(SWAP_APPROVAL_TYPEHASH, _hashApproval(s.payment), s.tokenIn, s.maxAmountIn, s.fee))
        );
    }

    function currentRecipient(bytes calldata vendorName) external view returns (address recipient) {
        recipient = EnsAddrReader.resolveAddr(i_root, vendorName);
    }

    function _authorise(Approval calldata a, bytes32 digest, bytes calldata signature) internal view {
        if (block.timestamp > a.expiry) revert PayeeSettlement__Expired(a.expiry);
        if (s_paid[a.payer][a.invoiceId]) revert PayeeSettlement__AlreadyPaid(a.invoiceId);

        address approver = s_approverOf[a.payer];
        if (approver == address(0)) approver = a.payer;
        if (!SignatureChecker.isValidSignatureNow(approver, digest, signature)) {
            revert PayeeSettlement__BadSignature();
        }

        address current;
        try this.currentRecipient(a.vendorName) returns (address r) {
            current = r;
        } catch (bytes memory reason) {
            revert PayeeSettlement__NoRecord(a.vendorName, reason);
        }
        if (current != a.recipient) revert PayeeSettlement__AddressChanged(a.recipient, current);
    }

    function _hashApproval(Approval calldata a) internal pure returns (bytes32 h) {
        h = keccak256(
            abi.encode(
                APPROVAL_TYPEHASH,
                a.invoiceId,
                keccak256(a.vendorName),
                a.recipient,
                a.token,
                a.amount,
                a.expiry,
                a.payer
            )
        );
    }
}
