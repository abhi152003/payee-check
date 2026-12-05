// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// Minimal slice of the ENSv2 IRegistry interface.
interface IEnsV2Registry {
    function getSubregistry(string calldata label) external view returns (IEnsV2Registry);
    function getResolver(string calldata label) external view returns (address);
}

/// ENSIP-10 extended resolver. ENSv2 PermissionedResolver only answers through
/// `resolve`; it has no plain `addr(bytes32)` getter.
interface IExtendedResolver {
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory);
}

/// Resolves an ENSv2 name's ETH address (coin type 60) entirely on-chain.
///
/// Walks the registry tree from the root, keeps the deepest resolver found
/// (longest-suffix match, same rule as UniversalResolverV2.findResolver), then
/// asks that resolver for `addr(node)` through `resolve(name, data)`.
///
/// Reverts instead of returning zero, so a caller can never pay address(0):
/// - `NoResolver`: no resolver anywhere on the path
/// - `ResolveFailed`: the resolver reverted, including an OffchainLookup
///   (contracts can't follow CCIP-Read, so off-chain records are refused)
/// - `NoAddress`: the record is empty
library EnsAddrReader {
    error InvalidDnsName();
    error NoResolver(bytes name);
    error ResolveFailed(bytes name, bytes reason);
    error NoAddress(bytes name);

    function resolveAddr(IEnsV2Registry root, bytes memory dnsName) internal view returns (address) {
        (address resolver,) = findResolver(root, dnsName);
        bytes32 node = namehash(dnsName);
        bytes memory call_ = abi.encodeWithSelector(bytes4(keccak256("addr(bytes32)")), node);

        (bool ok, bytes memory ret) =
            resolver.staticcall(abi.encodeCall(IExtendedResolver.resolve, (dnsName, call_)));
        if (!ok) revert ResolveFailed(dnsName, ret);

        bytes memory inner = abi.decode(ret, (bytes));
        if (inner.length != 32) revert NoAddress(dnsName);
        address a = abi.decode(inner, (address));
        if (a == address(0)) revert NoAddress(dnsName);
        return a;
    }

    /// Returns the deepest resolver on the path and how many labels deep it was found.
    function findResolver(IEnsV2Registry root, bytes memory dnsName)
        internal
        view
        returns (address resolver, uint256 depth)
    {
        string[] memory labels = splitLabels(dnsName);
        IEnsV2Registry registry = root;
        // labels[0] is the leaf, labels[n-1] the TLD. Walk TLD -> leaf.
        for (uint256 i = labels.length; i > 0; i--) {
            string memory label = labels[i - 1];
            address r = registry.getResolver(label);
            if (r != address(0)) {
                resolver = r;
                depth = labels.length - (i - 1);
            }
            registry = registry.getSubregistry(label);
            if (address(registry) == address(0)) break;
        }
        if (resolver == address(0)) revert NoResolver(dnsName);
    }

    function splitLabels(bytes memory dnsName) internal pure returns (string[] memory labels) {
        uint256 count;
        uint256 pos;
        while (true) {
            if (pos >= dnsName.length) revert InvalidDnsName();
            uint8 len = uint8(dnsName[pos]);
            if (len == 0) break;
            pos += 1 + len;
            count++;
        }
        if (pos != dnsName.length - 1 || count == 0) revert InvalidDnsName();

        labels = new string[](count);
        pos = 0;
        for (uint256 i; i < count; i++) {
            uint8 len = uint8(dnsName[pos]);
            bytes memory label = new bytes(len);
            for (uint256 j; j < len; j++) {
                label[j] = dnsName[pos + 1 + j];
            }
            labels[i] = string(label);
            pos += 1 + len;
        }
    }

    function namehash(bytes memory dnsName) internal pure returns (bytes32 node) {
        string[] memory labels = splitLabels(dnsName);
        for (uint256 i = labels.length; i > 0; i--) {
            node = keccak256(abi.encodePacked(node, keccak256(bytes(labels[i - 1]))));
        }
    }
}
