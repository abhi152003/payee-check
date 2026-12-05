// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {Test} from "forge-std/Test.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {ERC20Mock} from "@openzeppelin/contracts/mocks/token/ERC20Mock.sol";
import {MockResolver} from "test/mocks/MockEns.sol";
import {SettlementBase} from "test/PayeeSettlement.t.sol";

contract SettlementHandler is Test {
    PayeeSettlement internal immutable i_settlement;
    ERC20Mock internal immutable i_token;
    MockResolver internal immutable i_resolver;
    bytes32 internal immutable i_node;
    bytes internal s_name;
    address internal immutable i_payer;
    uint256 internal immutable i_approverKey;

    address[] public s_recipients;
    uint256 public s_ghostSettled;
    uint256 public s_ghostWrongRecipientPaid;
    uint256 public s_ghostDoublePaid;
    mapping(bytes32 => bool) internal s_seen;

    constructor(
        PayeeSettlement settlement,
        ERC20Mock token,
        MockResolver resolver,
        bytes32 node,
        bytes memory name,
        address payer,
        uint256 approverKey,
        address firstRecipient
    ) {
        i_settlement = settlement;
        i_token = token;
        i_resolver = resolver;
        i_node = node;
        s_name = name;
        i_payer = payer;
        i_approverKey = approverKey;
        s_recipients.push(firstRecipient);
    }

    function recipientCount() external view returns (uint256) {
        return s_recipients.length;
    }

    function settle(uint8 invoiceSeed, uint256 recipientSeed, uint256 amount) external {
        bytes32 id = bytes32(uint256(invoiceSeed));
        address approved = s_recipients[recipientSeed % s_recipients.length];
        amount = bound(amount, 0, i_token.balanceOf(i_payer));
        PayeeSettlement.Approval memory a = PayeeSettlement.Approval({
            invoiceId: id,
            vendorName: s_name,
            recipient: approved,
            token: address(i_token),
            amount: amount,
            expiry: uint64(block.timestamp + 1 days),
            payer: i_payer
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(i_approverKey, i_settlement.approvalDigest(a));
        address current = i_resolver.s_addr(i_node);

        try i_settlement.settle(a, abi.encodePacked(r, s, v)) {
            if (approved != current) s_ghostWrongRecipientPaid++;
            if (s_seen[id]) s_ghostDoublePaid++;
            s_seen[id] = true;
            s_ghostSettled += amount;
        } catch {}
    }

    function changeAddress(address next) external {
        if (next == address(0) || next == i_payer) return;
        i_resolver.setAddr(i_node, next);
        s_recipients.push(next);
    }

    function warp(uint32 dt) external {
        vm.warp(block.timestamp + dt);
    }
}

contract PayeeSettlementInvariantTest is SettlementBase {
    SettlementHandler internal s_handler;

    function setUp() public override {
        super.setUp();
        s_handler = new SettlementHandler(
            s_settlement, s_token, s_resolver, s_vendorNode, VENDOR, s_payer, s_approverKey, s_vendorAddr
        );
        targetContract(address(s_handler));
    }

    function invariant_PayerOutflowEqualsSettled() public view {
        assertEq(FUNDS - s_token.balanceOf(s_payer), s_handler.s_ghostSettled());
    }

    function invariant_NeverPaysStaleRecipient() public view {
        assertEq(s_handler.s_ghostWrongRecipientPaid(), 0);
    }

    function invariant_InvoicePaidAtMostOnce() public view {
        assertEq(s_handler.s_ghostDoublePaid(), 0);
    }

    function invariant_TokensConserved() public view {
        uint256 total = s_token.balanceOf(s_payer);
        uint256 n = s_handler.recipientCount();
        for (uint256 i; i < n; ++i) {
            address r = s_handler.s_recipients(i);
            bool dup;
            for (uint256 j; j < i; ++j) {
                if (s_handler.s_recipients(j) == r) dup = true;
            }
            if (!dup && r != s_payer) total += s_token.balanceOf(r);
        }
        assertEq(total, FUNDS);
    }
}
