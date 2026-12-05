// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EnsAddrReader, IEnsV2Registry} from "./lib/EnsAddrReader.sol";

contract EnsAddrProbe {
    event Resolved(bytes name, address addr, uint256 gasUsed);

    IEnsV2Registry public immutable ROOT;

    constructor(IEnsV2Registry root) {
        ROOT = root;
    }

    function probe(bytes calldata dnsName) external returns (address addr) {
        uint256 start = gasleft();
        addr = EnsAddrReader.resolveAddr(ROOT, dnsName);
        emit Resolved(dnsName, addr, start - gasleft());
    }
}
