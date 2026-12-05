// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {EnsAddrProbe} from "src/EnsAddrProbe.sol";
import {IEnsV2Registry} from "src/lib/EnsAddrReader.sol";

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
