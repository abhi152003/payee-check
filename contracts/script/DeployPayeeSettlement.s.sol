// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {Script, console} from "forge-std/Script.sol";
import {PayeeSettlement} from "src/PayeeSettlement.sol";
import {IEnsV2Registry} from "src/lib/EnsAddrReader.sol";
import {ISwapRouter02} from "src/interfaces/ISwapRouter02.sol";

contract DeployPayeeSettlement is Script {
    function run() external returns (PayeeSettlement settlement) {
        string memory path = string.concat(vm.projectRoot(), "/../deployments/sepolia.json");
        string memory json = vm.readFile(path);
        IEnsV2Registry root = IEnsV2Registry(vm.parseJsonAddress(json, ".ens.rootRegistry"));
        ISwapRouter02 router = ISwapRouter02(vm.parseJsonAddress(json, ".uniswap.swapRouter02"));

        vm.startBroadcast();
        settlement = deploy(root, router);
        vm.stopBroadcast();

        console.log("PayeeSettlement", address(settlement));
        vm.writeJson(vm.toString(address(settlement)), path, ".contracts.settlement");
        vm.writeJson(vm.toString(block.number), path, ".contracts.settlementFromBlock");
    }

    function deploy(IEnsV2Registry root, ISwapRouter02 router) public returns (PayeeSettlement settlement) {
        settlement = new PayeeSettlement(root, router);
    }
}
