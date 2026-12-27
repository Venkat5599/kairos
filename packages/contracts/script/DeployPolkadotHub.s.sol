// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IntentRegistry} from "../src/IntentRegistry.sol";

/// @notice Deploys the registry. Sign with --account or --private-key; no key is read from a file.
contract DeployPolkadotHub is Script {
    function run() external returns (IntentRegistry registry) {
        require(block.chainid == 420420417, "Not Polkadot Hub TestNet");
        vm.startBroadcast();
        registry = new IntentRegistry();
        vm.stopBroadcast();
        console.log("IntentRegistry", address(registry));
        console.log("Block", block.number);
    }
}
