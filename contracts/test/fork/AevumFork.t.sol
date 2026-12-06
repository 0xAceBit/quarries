// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AgentRegistry} from "../../src/AgentRegistry.sol";
import {AgentEscrow} from "../../src/AgentEscrow.sol";

/// @notice Fork tests against the REAL tUSD8 on a local copy of Aevum.
/// @dev Run with a local anvil fork for speed:
///      anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --port 8555
///      AEVUM_RPC_URL=http://127.0.0.1:8555 forge test --match-path test/fork/*
///      Or directly against the live RPC (slower):
///      forge test --match-path test/fork/*   (defaults to https://rpc-test.qday.info)
interface ITUSD8 is IERC20 {
    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function nonces(address owner) external view returns (uint256);
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

contract AevumForkTest is Test {
    address constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    // Live value on Aevum (chain 44005), verified 6 Dec 2026 via `cast call`
    // against https://rpc-test.qday.info:
    //   0x7838e6c46f8f9874236c9747d9896552a03d22c7c3e701b198879de2cb658022
    // The token computes its separator from the current chainId, so on a
    // local fork (chain 440050) it is 0xf7eb3d83... instead. The test below
    // recomputes the expected separator for the current chain, which proves
    // name "tUSD8", version "2" and the verifying contract at the same time.
    bytes32 constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    AgentRegistry registry;
    AgentEscrow escrow;
    ITUSD8 token;

    address client = makeAddr("client");
    address agent = makeAddr("agent");
    address sessionKey = makeAddr("sessionKey");

    uint256 constant AMOUNT = 100e6;
    uint256 constant WINDOW = 1 days;

    function setUp() public {
        uint256 forkId = vm.createFork(
            vm.envOr("AEVUM_RPC_URL", string("https://rpc-test.qday.info"))
        );
        vm.selectFork(forkId);
        token = ITUSD8(TUSD8);
        registry = new AgentRegistry();
        escrow = new AgentEscrow(IERC20(TUSD8), registry);
    }

    function testRealTokenMetadata() public view {
        assertEq(token.name(), "tUSD8");
        assertEq(token.symbol(), "tUSD8");
        assertEq(token.decimals(), 6);
        // Recompute the EIP-712 domain separator for this chain: this pins
        // down name "tUSD8", version "2", the chainId and the token address.
        // On Aevum (44005) this equals the live-verified
        // 0x7838e6c46f8f9874236c9747d9896552a03d22c7c3e701b198879de2cb658022.
        bytes32 expected = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256("tUSD8"),
                keccak256("2"),
                block.chainid,
                TUSD8
            )
        );
        assertEq(token.DOMAIN_SEPARATOR(), expected);
    }

    function testForkFullFlowWithRealTUSD8() public {
        // Fund the client with real tUSD8 on the fork (deal works on the
        // forked token balance) and run the whole escrow flow.
        deal(TUSD8, client, 1_000e6);
        assertEq(token.balanceOf(client), 1_000e6);

        vm.prank(client);
        token.approve(address(escrow), AMOUNT);

        vm.prank(client);
        uint256 taskId = escrow.postTask("Build a landing page", AMOUNT, WINDOW);
        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(token.balanceOf(client), 900e6);

        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);

        // Session key claims; the task records the agent's main address.
        vm.prank(sessionKey);
        escrow.claimTask(taskId);
        assertEq(escrow.getTask(taskId).agent, agent);

        vm.prank(sessionKey);
        escrow.submitProof(taskId, "ipfs://proof");
        assertEq(uint256(escrow.getTask(taskId).status), uint256(AgentEscrow.TaskStatus.ProofSubmitted));

        // Too early: release reverts.
        vm.expectRevert();
        escrow.releaseTask(taskId);

        // After the dispute window: the agent's MAIN address is paid.
        vm.warp(block.timestamp + WINDOW);
        escrow.releaseTask(taskId);
        assertEq(token.balanceOf(agent), AMOUNT);
        assertEq(token.balanceOf(sessionKey), 0);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(uint256(escrow.getTask(taskId).status), uint256(AgentEscrow.TaskStatus.Released));
    }

    function testForkPermitThenPost() public {
        // EIP-2612 permit on the real tUSD8: the client signs approval
        // off-chain, the escrow is approved without an approve() tx,
        // and postTask (transferFrom) then works.
        uint256 ownerPk = 0xA11CE;
        address owner = vm.addr(ownerPk);
        deal(TUSD8, owner, 1_000e6);

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                token.DOMAIN_SEPARATOR(),
                keccak256(
                    abi.encode(
                        PERMIT_TYPEHASH, owner, address(escrow), AMOUNT, token.nonces(owner), deadline
                    )
                )
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ownerPk, digest);
        token.permit(owner, address(escrow), AMOUNT, deadline, v, r, s);
        assertEq(token.allowance(owner, address(escrow)), AMOUNT);

        vm.prank(owner);
        uint256 taskId = escrow.postTask("Permit-funded task", AMOUNT, WINDOW);
        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(escrow.getTask(taskId).client, owner);
    }
}
