// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

/// Placeholder so `forge test` runs on the empty project. Delete once
/// EnsAddrReader (PER-180) and PayeeSettlement (PER-185) have real tests.
contract ScaffoldTest is Test {
    function test_toolchain() public pure {
        assertEq(uint256(1), 1);
    }
}
