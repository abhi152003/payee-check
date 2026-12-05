// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {Script, console} from "forge-std/Script.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {IEnsV2Registry} from "src/lib/EnsAddrReader.sol";

contract DeployPayeeSettlement is Script {
    function run() external returns (PayeeSettlement settlement) {
        string memory path = string.concat(vm.projectRoot(), "/../deployments/sepolia.json");
        IEnsV2Registry root = IEnsV2Registry(vm.parseJsonAddress(vm.readFile(path), ".ens.rootRegistry"));

        vm.startBroadcast();
        settlement = deploy(root);
        vm.stopBroadcast();

        console.log("PayeeSettlement", address(settlement));
        vm.writeJson(vm.toString(address(settlement)), path, ".contracts.settlement");
        vm.writeJson(vm.toString(block.number), path, ".contracts.settlementFromBlock");
    }

    function deploy(IEnsV2Registry root) public returns (PayeeSettlement settlement) {
        settlement = new PayeeSettlement(root);
    }
}
