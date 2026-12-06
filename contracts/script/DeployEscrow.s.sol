// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {AgentEscrow} from "../src/AgentEscrow.sol";

/// @notice Deploys only AgentEscrow against the already-live AgentRegistry.
/// @dev Recovery for a stuck deployment: the original escrow deploy
///      (tx 0x70673df3c11c8dc099fd26fe11a97ca020e0176032e9d9a03b40dec97deb5987)
///      has been pending for 90+ minutes while the chain advanced 6,400+ blocks.
///      The deployer's on-chain nonce is still 1, so this re-broadcasts the same
///      deployment at the same nonce with a slightly higher gas price, replacing
///      the stuck transaction. The contract address is determined by sender +
///      nonce, so it will be the same address (0xb8f3f7d36756C48B5E3c76a28b11177F0106cA2D).
contract DeployEscrow is Script {
    address constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    address constant LIVE_REGISTRY = 0x43a9362D0c7EEd367D5A19c1685928a65E603498;

    function run() external returns (AgentEscrow escrow) {
        vm.startBroadcast();
        escrow = new AgentEscrow(IERC20(AEVUM_TUSD8), AgentRegistry(LIVE_REGISTRY));
        vm.stopBroadcast();

        console.log("chainId       ", block.chainid);
        console.log("AgentRegistry ", LIVE_REGISTRY);
        console.log("AgentEscrow   ", address(escrow));
    }
}
