// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, console} from "forge-std/Test.sol";
import {EnsAddrReader, IEnsV2Registry} from "../src/lib/EnsAddrReader.sol";

interface IUniversalResolverV2 {
    function findResolver(bytes calldata name) external view returns (address, bytes32, uint256);
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory, address);
}

/// Exposes the internal library so reverts surface as external call reverts.
contract ReaderHarness {
    function resolveAddr(IEnsV2Registry root, bytes memory name) external view returns (address) {
        return EnsAddrReader.resolveAddr(root, name);
    }

    function findResolver(IEnsV2Registry root, bytes memory name) external view returns (address r, uint256 d) {
        return EnsAddrReader.findResolver(root, name);
    }
}

contract EnsAddrReaderUnitTest is Test {
    function test_namehash_matchesEns() public pure {
        // namehash("eth") and namehash("vitalik.eth") from ENSIP-1
        assertEq(
            EnsAddrReader.namehash(hex"0365746800"),
            0x93cdeb708b7545dc668eb9280176169d1c33cfd8ed6f04690a0bcc88a93fc4ae
        );
        assertEq(
            EnsAddrReader.namehash(hex"07766974616c696b0365746800"),
            0xee6c4522aab0003e8d14cd40a6af439055fd2577951148c14b6cea9a53475835
        );
    }

    function test_splitLabels() public pure {
        string[] memory l = EnsAddrReader.splitLabels(hex"0762696c6c696e670676656e646f720365746800");
        assertEq(l.length, 3);
        assertEq(l[0], "billing");
        assertEq(l[1], "vendor");
        assertEq(l[2], "eth");
    }

    function test_splitLabels_rejectsMalformed() public {
        ReaderHarness h = new ReaderHarness();
        vm.expectRevert(EnsAddrReader.InvalidDnsName.selector);
        h.findResolver(IEnsV2Registry(address(1)), hex"05657468"); // length runs past the end
        vm.expectRevert(EnsAddrReader.InvalidDnsName.selector);
        h.findResolver(IEnsV2Registry(address(1)), hex"00"); // root name only
    }
}

/// Runs against a Sepolia fork. Uses SEPOLIA_RPC_URL when set.
contract EnsAddrReaderForkTest is Test {
    IEnsV2Registry root;
    IUniversalResolverV2 ur;
    ReaderHarness h;

    function setUp() public {
        string memory rpc = vm.envOr("SEPOLIA_RPC_URL", string("https://ethereum-sepolia-rpc.publicnode.com"));
        vm.createSelectFork(rpc);
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/../deployments/sepolia.json"));
        root = IEnsV2Registry(vm.parseJsonAddress(json, ".ens.rootRegistry"));
        ur = IUniversalResolverV2(vm.parseJsonAddress(json, ".ens.universalResolver"));
        h = new ReaderHarness();
    }

    function _dns(string memory label) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, hex"0365746800");
    }

    /// Our registry walk must pick the same resolver as the official UniversalResolverV2.
    function test_findResolver_matchesUniversalResolver() public view {
        string[4] memory labels = ["accepted-demo", "aegisdesk", "aegisfleet", "adtyaz-dao"];
        for (uint256 i; i < labels.length; i++) {
            bytes memory name = _dns(labels[i]);
            (address ours,) = h.findResolver(root, name);
            (address theirs,,) = ur.findResolver(name);
            console.log(labels[i], ours);
            assertEq(ours, theirs, labels[i]);
        }
    }

    /// For every candidate name with an on-chain addr record, our result must equal the
    /// UniversalResolverV2's. Logs which names actually have a record.
    function test_resolveAddr_matchesUniversalResolver() public {
        string[4] memory labels = ["accepted-demo", "aegisdesk", "aegisfleet", "adtyaz-dao"];
        uint256 resolved;
        for (uint256 i; i < labels.length; i++) {
            bytes memory name = _dns(labels[i]);
            bytes memory call_ = abi.encodeWithSignature("addr(bytes32)", EnsAddrReader.namehash(name));

            try ur.resolve(name, call_) returns (bytes memory ret, address) {
                address expected = abi.decode(ret, (address));
                if (expected == address(0)) {
                    vm.expectRevert();
                    h.resolveAddr(root, name);
                    console.log(labels[i], "no addr record");
                    continue;
                }
                uint256 g = gasleft();
                address got = h.resolveAddr(root, name);
                console.log(labels[i], got, g - gasleft());
                assertEq(got, expected, labels[i]);
                resolved++;
            } catch {
                console.log(labels[i], "universal resolver reverted");
            }
        }
        assertGt(resolved, 0, "no candidate name had an on-chain addr record");
    }

    /// After expiry the registry stops returning the resolver, so payment to an
    /// expired name must revert rather than pay its old address.
    function test_expiredName_reverts() public {
        bytes memory name = _dns("aegisdesk");
        assertTrue(h.resolveAddr(root, name) != address(0));
        vm.warp(block.timestamp + 20 * 365 days);
        vm.expectRevert(abi.encodeWithSelector(EnsAddrReader.NoResolver.selector, name));
        h.resolveAddr(root, name);
    }

    function test_unregisteredName_reverts() public {
        bytes memory name = _dns("payeecheck-definitely-not-registered-7f3a");
        vm.expectRevert();
        h.resolveAddr(root, name);
    }
}
