// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {EnsAddrReader, IEnsV2Registry} from "src/lib/EnsAddrReader.sol";
import {DeployPayeeSettlement} from "script/DeployPayeeSettlement.s.sol";
import {ISwapRouter02} from "src/interfaces/ISwapRouter02.sol";

interface IPermissionedResolver {
    function setAddress(bytes calldata name, uint256 coinType, bytes calldata addressBytes) external;
}

contract PayeeSettlementForkTest is Test {
    bytes internal constant VENDOR = hex"117061796565636865636b2d76656e646f720365746800";
    bytes internal constant UNREGISTERED = hex"1d7061796565636865636b2d6e6f742d726567697374657265642d7a7a390365746800";
    uint256 internal constant AMOUNT = 25e6;

    PayeeSettlement internal s_settlement;
    IERC20 internal s_usdc;
    IERC20 internal s_weth;
    uint24 internal s_fee;
    IPermissionedResolver internal s_vendorResolver;
    address internal s_treasurer;
    address internal s_payer;
    address internal s_approver;
    uint256 internal s_approverKey;

    function setUp() public {
        vm.createSelectFork(vm.envOr("SEPOLIA_RPC_URL", string("https://ethereum-sepolia-rpc.publicnode.com")));
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/../deployments/sepolia.json"));
        IEnsV2Registry root = IEnsV2Registry(vm.parseJsonAddress(json, ".ens.rootRegistry"));
        s_usdc = IERC20(vm.parseJsonAddress(json, ".tokens.usdc"));
        s_vendorResolver = IPermissionedResolver(vm.parseJsonAddress(json, ".resolvers.vendor"));
        s_weth = IERC20(vm.parseJsonAddress(json, ".tokens.weth"));
        s_fee = uint24(vm.parseJsonUint(json, ".uniswap.fee"));
        ISwapRouter02 router = ISwapRouter02(vm.parseJsonAddress(json, ".uniswap.swapRouter02"));
        s_settlement = new DeployPayeeSettlement().deploy(root, router);
        s_treasurer = s_settlement.currentRecipient(VENDOR);

        s_payer = makeAddr("payer");
        (s_approver, s_approverKey) = makeAddrAndKey("approver");
        deal(address(s_usdc), s_payer, 1_000e6);
        vm.startPrank(s_payer);
        s_usdc.approve(address(s_settlement), type(uint256).max);
        s_weth.approve(address(s_settlement), type(uint256).max);
        s_settlement.setApprover(s_approver);
        vm.stopPrank();
    }

    function _approval(bytes memory name, bytes32 id) internal view returns (PayeeSettlement.Approval memory a) {
        a = PayeeSettlement.Approval({
            invoiceId: id,
            vendorName: name,
            recipient: s_treasurer,
            token: address(s_usdc),
            amount: AMOUNT,
            expiry: uint64(block.timestamp + 1 hours),
            payer: s_payer
        });
    }

    function _sign(PayeeSettlement.Approval memory a) internal view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(s_approverKey, s_settlement.approvalDigest(a));
        sig = abi.encodePacked(r, s, v);
    }

    function _expectNoMovement(PayeeSettlement.Approval memory a, bytes memory sig, bytes memory err) internal {
        uint256 payerBefore = s_usdc.balanceOf(s_payer);
        uint256 recipientBefore = s_usdc.balanceOf(s_treasurer);
        vm.expectRevert(err);
        s_settlement.settle(a, sig);
        assertEq(s_usdc.balanceOf(s_payer), payerBefore);
        assertEq(s_usdc.balanceOf(s_treasurer), recipientBefore);
    }

    function test_Fork_VendorResolvesToTreasurer() public view {
        assertEq(s_treasurer, 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309);
    }

    function test_Fork_MatchPays() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        uint256 before = s_usdc.balanceOf(s_treasurer);
        s_settlement.settle(a, _sign(a));
        assertEq(s_usdc.balanceOf(s_treasurer), before + AMOUNT);
        assertEq(s_usdc.balanceOf(s_payer), 1_000e6 - AMOUNT);
        assertTrue(s_settlement.s_paid(s_payer, "inv-1"));
    }

    function test_Fork_RevertWhen_AddressChanged() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        bytes memory sig = _sign(a);
        address hijack = makeAddr("hijack");
        vm.prank(s_treasurer);
        s_vendorResolver.setAddress(VENDOR, 60, abi.encodePacked(hijack));
        _expectNoMovement(
            a,
            sig,
            abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AddressChanged.selector, s_treasurer, hijack)
        );
        assertEq(s_usdc.balanceOf(hijack), 0);
    }

    function test_Fork_RevertWhen_Expired() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        bytes memory sig = _sign(a);
        vm.warp(a.expiry + 1);
        _expectNoMovement(a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__Expired.selector, a.expiry));
    }

    function test_Fork_RevertWhen_Duplicate() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        bytes memory sig = _sign(a);
        s_settlement.settle(a, sig);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__AlreadyPaid.selector, bytes32("inv-1"))
        );
    }

    function test_Fork_RevertWhen_AddressRecordCleared() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        bytes memory sig = _sign(a);
        vm.prank(s_treasurer);
        s_vendorResolver.setAddress(VENDOR, 60, "");
        bytes memory reason = abi.encodeWithSelector(EnsAddrReader.NoAddress.selector, VENDOR);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__NoRecord.selector, VENDOR, reason)
        );
    }

    function test_Fork_RevertWhen_NameUnregistered() public {
        PayeeSettlement.Approval memory a = _approval(UNREGISTERED, "inv-1");
        bytes memory sig = _sign(a);
        bytes memory reason = abi.encodeWithSelector(EnsAddrReader.NoResolver.selector, UNREGISTERED);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__NoRecord.selector, UNREGISTERED, reason)
        );
    }

    function test_Fork_RevertWhen_VendorNameExpires() public {
        PayeeSettlement.Approval memory a = _approval(VENDOR, "inv-1");
        a.expiry = type(uint64).max;
        bytes memory sig = _sign(a);
        vm.warp(block.timestamp + 2 * 365 days);
        bytes memory reason = abi.encodeWithSelector(EnsAddrReader.NoResolver.selector, VENDOR);
        _expectNoMovement(
            a, sig, abi.encodeWithSelector(PayeeSettlement.PayeeSettlement__NoRecord.selector, VENDOR, reason)
        );
    }

    function _swap(bytes32 id, uint256 maxIn) internal view returns (PayeeSettlement.SwapApproval memory s) {
        s = PayeeSettlement.SwapApproval({
            payment: _approval(VENDOR, id), tokenIn: address(s_weth), maxAmountIn: maxIn, fee: s_fee
        });
    }

    function _signSwap(PayeeSettlement.SwapApproval memory s) internal view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(s_approverKey, s_settlement.swapApprovalDigest(s));
        sig = abi.encodePacked(r, ss, v);
    }

    function test_Fork_SwapPaysUsdcFromWeth() public {
        deal(address(s_weth), s_payer, 1 ether);
        PayeeSettlement.SwapApproval memory s = _swap("inv-swap", 0.01 ether);
        uint256 before = s_usdc.balanceOf(s_treasurer);
        s_settlement.settleWithSwap(s, _signSwap(s));
        assertEq(s_usdc.balanceOf(s_treasurer), before + AMOUNT);
        assertEq(s_usdc.balanceOf(s_payer), 1_000e6);
        assertLt(s_weth.balanceOf(s_payer), 1 ether);
        assertGt(s_weth.balanceOf(s_payer), 1 ether - 0.01 ether);
        assertEq(s_weth.balanceOf(address(s_settlement)), 0);
        assertTrue(s_settlement.s_paid(s_payer, "inv-swap"));
    }

    function test_Fork_SwapRevertsWhenMaxInTooLow() public {
        deal(address(s_weth), s_payer, 1 ether);
        PayeeSettlement.SwapApproval memory s = _swap("inv-swap", 1);
        bytes memory sig = _signSwap(s);
        uint256 before = s_usdc.balanceOf(s_treasurer);
        vm.expectRevert();
        s_settlement.settleWithSwap(s, sig);
        assertEq(s_usdc.balanceOf(s_treasurer), before);
        assertEq(s_weth.balanceOf(s_payer), 1 ether);
    }
}
