// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {IEnsV2Registry} from "src/lib/EnsAddrReader.sol";

contract MockRegistry is IEnsV2Registry {
    mapping(string label => IEnsV2Registry) internal s_sub;
    mapping(string label => address) internal s_resolver;

    function set(string calldata label, IEnsV2Registry sub, address resolver) external {
        s_sub[label] = sub;
        s_resolver[label] = resolver;
    }

    function getSubregistry(string calldata label) external view returns (IEnsV2Registry) {
        return s_sub[label];
    }

    function getResolver(string calldata label) external view returns (address) {
        return s_resolver[label];
    }
}

contract MockResolver {
    mapping(bytes32 node => address) public s_addr;

    function setAddr(bytes32 node, address a) external {
        s_addr[node] = a;
    }

    function resolve(bytes calldata, bytes calldata data) external view returns (bytes memory) {
        bytes32 node = abi.decode(data[4:], (bytes32));
        return abi.encode(s_addr[node]);
    }
}
