// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {ERC20Mock} from "@openzeppelin/contracts/mocks/token/ERC20Mock.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {SettlementBase} from "test/PayeeSettlement.t.sol";
import {MockSwapRouter} from "test/mocks/MockSwapRouter.sol";

contract PayeeSettlementSwapTest is SettlementBase {
    ERC20Mock internal s_tokenIn;
    uint24 internal constant FEE = 500;

    function setUp() public override {
        super.setUp();
        s_tokenIn = new ERC20Mock();
        s_tokenIn.mint(s_payer, FUNDS * 4);
        vm.prank(s_payer);
        s_tokenIn.approve(address(s_settlement), type(uint256).max);
    }

    function _swap(bytes32 id, uint256 amount, uint256 maxIn)
        internal
        view
        returns (PayeeSettlement.SwapApproval memory s)
    {
        s = PayeeSettlement.SwapApproval({
            payment: _approval(id, amount), tokenIn: address(s_tokenIn), maxAmountIn: maxIn, fee: FEE
        });
    }

    function _signSwap(uint256 key, PayeeSettlement.SwapApproval memory s) internal view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(key, s_settlement.swapApprovalDigest(s));
        sig = abi.encodePacked(r, ss, v);
    }

    function _expectNoMovement(PayeeSettlement.SwapApproval memory s, bytes memory sig, bytes memory err) internal {
        uint256 payerIn = s_tokenIn.balanceOf(s_payer);
        uint256 recipientOut = s_token.balanceOf(s.payment.recipient);
        vm.expectRevert(err);
        s_settlement.settleWithSwap(s, sig);
        assertEq(s_tokenIn.balanceOf(s_payer), payerIn, "payer tokenIn moved");
        assertEq(s_token.balanceOf(s.payment.recipient), recipientOut, "recipient balance moved");
        assertFalse(s_settlement.s_paid(s_payer, s.payment.invoiceId));
    }

    function testFuzz_SettleWithSwap_DeliversExactAmountAndRefunds(bytes32 id, uint256 amount, uint256 slack) public {
        amount = bound(amount, 1, FUNDS);
        slack = bound(slack, 0, FUNDS);
        uint256 needed = amount * s_router.s_inPerOut();
        PayeeSettlement.SwapApproval memory s = _swap(id, amount, needed + slack);

        vm.expectEmit(address(s_settlement));
        emit PayeeSettlement.Settled(s_payer, id, s_vendorAddr, VENDOR, address(s_token), amount);
        vm.expectEmit(address(s_settlement));
        emit PayeeSettlement.SwappedIn(s_payer, id, address(s_tokenIn), needed);
        s_settlement.settleWithSwap(s, _signSwap(s_approverKey, s));

        assertTrue(s_settlement.s_paid(s_payer, id));
        assertEq(s_token.balanceOf(s_vendorAddr), amount);
        assertEq(s_tokenIn.balanceOf(s_payer), FUNDS * 4 - needed);
        assertEq(s_tokenIn.balanceOf(address(s_settlement)), 0);
        assertEq(s_tokenIn.allowance(address(s_settlement), address(s_router)), 0);
    }

    function test_RevertWhen_PlainApprovalSignatureUsedForSwap() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        _expectNoMovement(
            s,
            _sign(s_approverKey, s.payment),
            abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector)
        );
    }

    function testFuzz_RevertWhen_SwapFieldTampered(uint256 field, uint256 noise) public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        noise = bound(noise, 1, type(uint16).max);
        field = bound(field, 0, 3);
        if (field == 0) s.maxAmountIn += noise;
        else if (field == 1) s.fee = FEE + uint24(noise);
        else if (field == 2) s.payment.recipient = makeAddr("attacker");
        else s.payment.amount += noise;
        _expectNoMovement(s, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector));
    }

    function test_RevertWhen_SwapTokenInTampered() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        ERC20Mock other = new ERC20Mock();
        s.tokenIn = address(other);
        vm.expectRevert(abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__BadSignature.selector));
        s_settlement.settleWithSwap(s, sig);
    }

    function test_RevertWhen_SwapAddressChanged() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        address hijack = makeAddr("hijack");
        s_resolver.setAddr(s_vendorNode, hijack);
        _expectNoMovement(
            s,
            sig,
            abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AddressChanged.selector, s_vendorAddr, hijack)
        );
        assertEq(s_token.balanceOf(hijack), 0);
    }

    function test_RevertWhen_SwapExpired() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        vm.warp(s.payment.expiry + 1);
        _expectNoMovement(
            s, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__Expired.selector, s.payment.expiry)
        );
    }

    function test_RevertWhen_TokenInIsTheInvoiceToken() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        s.tokenIn = address(s_token);
        bytes memory sig = _signSwap(s_approverKey, s);
        vm.expectRevert(abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__SameToken.selector, address(s_token)));
        s_settlement.settleWithSwap(s, sig);
    }

    function test_RevertWhen_PriceMovedPastMaxIn() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 2e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        s_router.setRate(3);
        _expectNoMovement(s, sig, abi.encodeWithSelector(MockSwapRouter.MockSwapRouter__TooMuchIn.selector, 3e6, 2e6));
    }

    function test_RevertWhen_RouterDeliversLess() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        s_router.setShortBy(1);
        _expectNoMovement(
            s, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__ShortDelivery.selector, 1e6, 1e6 - 1)
        );
    }

    function test_SwapAndPlainShareThePaidLedger() public {
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        s_settlement.settle(a, _sign(s_approverKey, a));
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        bytes memory sig = _signSwap(s_approverKey, s);
        uint256 payerIn = s_tokenIn.balanceOf(s_payer);
        vm.expectRevert(abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AlreadyPaid.selector, bytes32("inv")));
        s_settlement.settleWithSwap(s, sig);
        assertEq(s_tokenIn.balanceOf(s_payer), payerIn);
        assertEq(s_token.balanceOf(s_vendorAddr), 1e6);
    }

    function test_PlainSettleRefusedAfterSwap() public {
        PayeeSettlement.SwapApproval memory s = _swap("inv", 1e6, 3e6);
        s_settlement.settleWithSwap(s, _signSwap(s_approverKey, s));
        PayeeSettlement.Approval memory a = _approval("inv", 1e6);
        bytes memory sig = _sign(s_approverKey, a);
        vm.expectRevert(abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AlreadyPaid.selector, bytes32("inv")));
        s_settlement.settle(a, sig);
    }
}
