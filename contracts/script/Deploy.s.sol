// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {AgentEscrow} from "../src/AgentEscrow.sol";
import {MockUSD8} from "../test/MockUSD8.sol";

/// @notice Deploys AgentRegistry, then AgentEscrow (registry + tUSD8).
/// @dev Token selection:
///      - TUSD8 env var (if set) wins.
///      - Else the real tUSD8 on Aevum testnet (44005) / a fork of it.
///      - Else (plain local anvil, no tUSD8 code): deploys MockUSD8 and
///        mints 1,000 to the deployer. Never deploys a mock on a live chain.
///      Transactions are legacy (type 0): Aevum uses legacy transactions,
///      so broadcast with `--legacy`.
///
///      Live deploy (once the deployer wallet is funded):
///        forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info \
///          --account <keystore-account> --broadcast --legacy
///      Local fork check:
///        anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555
///        forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8555 \
///          --private-key <anvil-key> --broadcast --legacy
contract Deploy is Script {
    address constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (AgentRegistry registry, AgentEscrow escrow, address token) {
        vm.startBroadcast();
        token = vm.envOr("TUSD8", address(0));
        if (token == address(0)) {
            if (AEVUM_TUSD8.code.length > 0) {
                token = AEVUM_TUSD8;
            } else {
                require(
                    block.chainid == 31337,
                    "tUSD8 not found on this chain. Set TUSD8 or use Aevum testnet (44005) / a fork."
                );
                token = address(new MockUSD8());
                MockUSD8(token).mint(msg.sender, 1_000e6);
            }
        }

        registry = new AgentRegistry();
        escrow = new AgentEscrow(IERC20(token), registry);
        vm.stopBroadcast();

        console.log("chainId       ", block.chainid);
        console.log("token (tUSD8) ", token);
        console.log("AgentRegistry ", address(registry));
        console.log("AgentEscrow   ", address(escrow));
    }
}
