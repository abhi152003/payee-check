// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {Test} from "forge-std/Test.sol";
import {ERC20Mock} from "@openzeppelin/contracts/mocks/token/ERC20Mock.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {EnsAddrReader, IEnsV2Registry} from "src/lib/EnsAddrReader.sol";
import {DeployPayeeSettlement} from "script/DeployPayeeSettlement.s.sol";
import {MockRegistry, MockResolver} from "test/mocks/MockEns.sol";
import {MockSwapRouter} from "test/mocks/MockSwapRouter.sol";

abstract contract SettlementBase is Test {
    bytes internal constant VENDOR = hex"0676656e646f720365746800";
    bytes internal constant UNREGISTERED = hex"076e6f626f64793f0365746800";
    uint256 internal constant FUNDS = 1_000_000e6;

    PayeeSettlement internal s_settlement;
    ERC20Mock internal s_token;
    MockRegistry internal s_root;
    MockResolver internal s_resolver;
    MockSwapRouter internal s_router;
    address internal s_payer;
    uint256 internal s_payerKey;
    address internal s_approver;
    uint256 internal s_approverKey;
    address internal s_vendorAddr = makeAddr("vendor");
    bytes32 internal s_vendorNode;

    function setUp() public virtual {
        (s_payer, s_payerKey) = makeAddrAndKey("payer");
        (s_approver, s_approverKey) = makeAddrAndKey("approver");

        s_root = new MockRegistry();
        MockRegistry eth = new MockRegistry();
        s_resolver = new MockResolver();
        s_root.set("eth", eth, address(0));
        eth.set("vendor", IEnsV2Registry(address(0)), address(s_resolver));
        s_vendorNode = EnsAddrReader.namehash(VENDOR);
        s_resolver.setAddr(s_vendorNode, s_vendorAddr);

        s_router = new MockSwapRouter();
        s_settlement = new DeployPayeeSettlement().deploy(s_root, s_router);
        s_token = new ERC20Mock();
        s_token.mint(s_payer, FUNDS);
        vm.startPrank(s_payer);
        s_token.approve(address(s_settlement), type(uint256).max);
        s_settlement.setApprover(s_approver);
        vm.stopPrank();
    }

    function _approval(bytes32 id, uint256 amount) internal view returns (PayeeSettlement.Approval memory a) {
        a = PayeeSettlement.Approval({
            invoiceId: id,
            vendorName: VENDOR,
            recipient: s_vendorAddr,
            token: address(s_token),
            amount: amount,
            expiry: uint64(block.timestamp + 1 hours),
            payer: s_payer
        });
    }

    function _sign(uint256 key, PayeeSettlement.Approval memory a) internal view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, s_settlement.approvalDigest(a));
        sig = abi.encodePacked(r, s, v);
    }
}

contract PayeeSettlementTest is SettlementBase {
    function _expectNoMovement(PayeeSettlement.Approval memory a, bytes memory sig, bytes memory err) internal {
        uint256 payerBefore = s_token.balanceOf(s_payer);
        uint256 recipientBefore = s_token.balanceOf(a.recipient);
        vm.expectRevert(err);
        s_settlement.settle(a, sig);
        assertEq(s_token.balanceOf(s_payer), payerBefore, "payer balance moved");
        assertEq(s_token.balanceOf(a.recipient), recipientBefore, "recipient balance moved");
    }

    function testFuzz_Settle_PaysApprovedRecipient(bytes32 id, uint256 amount, address caller) public {
        amount = bound(amount, 0, FUNDS);
        PayeeSettlement.Approval memory a = _approval(id, amount);
        bytes memory sig = _sign(s_approverKey, a);

        vm.expectEmit(address(s_settlement));
        emit PayeeSettlement.Settled(s_payer, id, s_vendorAddr, VENDOR, address(s_token), amount);
        vm.prank(caller);
        s_settlement.settle(a, sig);

        assertTrue(s_settlement.s_paid(s_payer, id));
        assertEq(s_token.balanceOf(s_vendorAddr), amount);
        assertEq(s_token.balanceOf(s_payer), FUNDS - amount);
    }

    function testFuzz_RevertWhen_Expired(uint256 late) public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        vm.warp(a.expiry + bound(late, 1, 3650 days));
        _expectNoMovement(a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__Expired.selector, a.expiry));
    }

    function test_SettleAtExactExpiry() public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        vm.warp(a.expiry);
        s_settlement.settle(a, sig);
        assertEq(s_token.balanceOf(s_vendorAddr), 1e6);
    }

    function testFuzz_RevertWhen_AlreadyPaid(bytes32 id, uint256 amount) public {
        amount = bound(amount, 0, FUNDS / 2);
        PayeeSettlement.Approval memory a = _approval(id, amount);
        bytes memory sig = _sign(s_approverKey, a);
        s_settlement.settle(a, sig);
        _expectNoMovement(a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AlreadyPaid.selector, id));
    }

    function test_SameInvoiceIdFromAnotherPayerIsIndependent() public {
        (address other, uint256 otherKey) = makeAddrAndKey("other payer");
        s_token.mint(other, 1e6);
        vm.prank(other);
        s_token.approve(address(s_settlement), type(uint256).max);

        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        s_settlement.settle(a, _sign(s_approverKey, a));
        a.payer = other;
        s_settlement.settle(a, _sign(otherKey, a));
        assertEq(s_token.balanceOf(s_vendorAddr), 2e6);
    }

    function testFuzz_RevertWhen_SignedByAnotherKey(uint256 key) public {
        key = bound(key, 1, 115792089237316195423570985008687907852837564279074904382605163141518161494336);
        vm.assume(key != s_approverKey);
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        _expectNoMovement(
            a, _sign(key, a), abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector)
        );
    }

    function test_RevertWhen_PayerSignsAfterSettingAnApprover() public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        _expectNoMovement(
            a, _sign(s_payerKey, a), abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector)
        );
    }

    function testFuzz_RevertWhen_FieldTampered(uint256 field, uint256 noise) public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        noise = bound(noise, 1, type(uint64).max);
        field = bound(field, 0, 4);
        if (field == 0) a.invoiceId = bytes32(uint256(a.invoiceId) ^ noise);
        else if (field == 1) a.recipient = address(uint160(a.recipient) ^ uint160(noise));
        else if (field == 2) a.amount += noise;
        else if (field == 3) a.expiry += 1;
        else a.vendorName = hex"0761747461636b720365746800";
        _expectNoMovement(a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector));
    }

    function testFuzz_RevertWhen_AddressChanged(address hijack) public {
        vm.assume(hijack != s_vendorAddr && hijack != address(0) && hijack != s_payer);
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        s_resolver.setAddr(s_vendorNode, hijack);
        _expectNoMovement(
            a,
            sig,
            abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AddressChanged.selector, s_vendorAddr, hijack)
        );
        assertEq(s_token.balanceOf(hijack), 0);
    }

    function test_RevertWhen_NoAddressRecord() public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        s_resolver.setAddr(s_vendorNode, address(0));
        bytes memory reason = abi.encodeWithSelector(EnsAddrReader.NoAddress.selector, VENDOR);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__NoRecord.selector, VENDOR, reason)
        );
    }

    function test_RevertWhen_NameUnregistered() public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        a.vendorName = UNREGISTERED;
        bytes memory sig = _sign(s_approverKey, a);
        bytes memory reason = abi.encodeWithSelector(EnsAddrReader.NoResolver.selector, UNREGISTERED);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__NoRecord.selector, UNREGISTERED, reason)
        );
    }

    function test_SetApprover_ReplacesTheSigner() public {
        address newApprover;
        uint256 newKey;
        (newApprover, newKey) = makeAddrAndKey("new approver");
        vm.prank(s_payer);
        s_settlement.setApprover(newApprover);

        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        _expectNoMovement(
            a, _sign(s_approverKey, a), abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector)
        );
        s_settlement.settle(a, _sign(newKey, a));
        assertEq(s_token.balanceOf(s_vendorAddr), 1e6);
    }
}
