// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {EnsAddrProbe} from "../src/EnsAddrProbe.sol";
import {IEnsV2Registry} from "../src/lib/EnsAddrReader.sol";

/// PER-180 live check: deploys EnsAddrProbe and resolves one name in a real
/// Sepolia transaction. The `Resolved` event in the receipt is the proof.
///
///   PROBE_LABEL=aegisdesk forge script script/ProbeEnsAddr.s.sol \
///     --rpc-url sepolia --private-key $TREASURER_PRIVATE_KEY --broadcast
contract ProbeEnsAddr is Script {
    function run() external {
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/../deployments/sepolia.json"));
        IEnsV2Registry root = IEnsV2Registry(vm.parseJsonAddress(json, ".ens.rootRegistry"));
        string memory label = vm.envString("PROBE_LABEL");
        bytes memory name = abi.encodePacked(uint8(bytes(label).length), label, hex"0365746800");

        vm.startBroadcast();
        EnsAddrProbe probe = new EnsAddrProbe(root);
        address resolved = probe.probe(name);
        vm.stopBroadcast();

        console.log("probe contract", address(probe));
        console.log("resolved", resolved);
    }
}
