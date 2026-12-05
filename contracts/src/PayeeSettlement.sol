// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {EnsAddrReader, IEnsV2Registry} from "src/lib/EnsAddrReader.sol";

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

    bytes32 public constant APPROVAL_TYPEHASH = keccak256(
        "Approval(bytes32 invoiceId,bytes vendorName,address recipient,address token,uint256 amount,uint64 expiry,address payer)"
    );

    IEnsV2Registry public immutable i_root;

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

    error PayeeSettlement__Expired(uint64 expiry);
    error PayeeSettlement__AlreadyPaid(bytes32 invoiceId);
    error PayeeSettlement__BadSignature();
    error PayeeSettlement__NoRecord(bytes vendorName, bytes reason);
    error PayeeSettlement__AddressChanged(address approved, address current);

    constructor(IEnsV2Registry root) EIP712("PayeeSettlement", "1") {
        i_root = root;
    }

    function setApprover(address approver) external {
        s_approverOf[msg.sender] = approver;
        emit ApproverSet(msg.sender, approver);
    }

    function settle(Approval calldata a, bytes calldata signature) external nonReentrant {
        if (block.timestamp > a.expiry) revert PayeeSettlement__Expired(a.expiry);
        if (s_paid[a.payer][a.invoiceId]) revert PayeeSettlement__AlreadyPaid(a.invoiceId);

        address approver = s_approverOf[a.payer];
        if (approver == address(0)) approver = a.payer;
        if (!SignatureChecker.isValidSignatureNow(approver, approvalDigest(a), signature)) {
            revert PayeeSettlement__BadSignature();
        }

        address current;
        try this.currentRecipient(a.vendorName) returns (address r) {
            current = r;
        } catch (bytes memory reason) {
            revert PayeeSettlement__NoRecord(a.vendorName, reason);
        }
        if (current != a.recipient) revert PayeeSettlement__AddressChanged(a.recipient, current);

        s_paid[a.payer][a.invoiceId] = true;
        emit Settled(a.payer, a.invoiceId, a.recipient, a.vendorName, a.token, a.amount);
        IERC20(a.token).safeTransferFrom(a.payer, a.recipient, a.amount);
    }

    function approvalDigest(Approval calldata a) public view returns (bytes32 digest) {
        digest = _hashTypedDataV4(
            keccak256(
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
            )
        );
    }

    function currentRecipient(bytes calldata vendorName) external view returns (address recipient) {
        recipient = EnsAddrReader.resolveAddr(i_root, vendorName);
    }
}
