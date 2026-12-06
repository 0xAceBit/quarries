// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {AgentEscrow} from "../src/AgentEscrow.sol";
import {MockUSD8} from "./MockUSD8.sol";

contract AgentEscrowTest is Test {
    AgentRegistry registry;
    AgentEscrow escrow;
    MockUSD8 token;

    address client = makeAddr("client");
    address agent = makeAddr("agent");
    address sessionKey = makeAddr("sessionKey");
    address otherAgent = makeAddr("otherAgent");
    address stranger = makeAddr("stranger");

    uint256 constant AMOUNT = 100e6; // 100 tUSD8 (6 decimals)
    uint256 constant WINDOW = 1 days;

    function setUp() public {
        registry = new AgentRegistry();
        token = new MockUSD8();
        escrow = new AgentEscrow(token, registry);

        token.mint(client, 1_000e6);
        vm.prank(client);
        token.approve(address(escrow), type(uint256).max);

        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);
        vm.prank(otherAgent);
        registry.registerAgent("other", makeAddr("otherSessionKey"));
    }

    // -- helpers ----------------------------------------------------------

    function _postTask() internal returns (uint256 taskId) {
        vm.prank(client);
        taskId = escrow.postTask("Build a landing page", AMOUNT, WINDOW);
    }

    function _postClaimAndProve() internal returns (uint256 taskId) {
        taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        vm.prank(agent);
        escrow.submitProof(taskId, "ipfs://proof");
    }

    function _task(uint256 taskId) internal view returns (AgentEscrow.Task memory) {
        return escrow.getTask(taskId);
    }

    // -- postTask ---------------------------------------------------------

    function testPostTaskMovesFundsAndSetsFields() public {
        uint256 clientBefore = token.balanceOf(client);
        vm.prank(client);
        uint256 taskId = escrow.postTask("Build a landing page", AMOUNT, WINDOW);

        assertEq(token.balanceOf(client), clientBefore - AMOUNT);
        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(escrow.taskCount(), 1);

        AgentEscrow.Task memory t = _task(taskId);
        assertEq(t.id, 0);
        assertEq(t.client, client);
        assertEq(t.agent, address(0));
        assertEq(t.amount, AMOUNT);
        assertEq(t.description, "Build a landing page");
        assertEq(uint256(t.status), uint256(AgentEscrow.TaskStatus.Open));
        assertEq(t.createdAt, block.timestamp);
        assertEq(t.proofURI, "");
        assertEq(t.disputeDeadline, 0);
        assertEq(t.disputeWindowSeconds, WINDOW);
    }

    function testPostTaskZeroAmountReverts() public {
        vm.prank(client);
        vm.expectRevert(AgentEscrow.ZeroAmount.selector);
        escrow.postTask("free work", 0, WINDOW);
    }

    function testPostTaskZeroWindowReverts() public {
        vm.prank(client);
        vm.expectRevert(AgentEscrow.ZeroDisputeWindow.selector);
        escrow.postTask("Build a landing page", AMOUNT, 0);
    }

    function testPostTaskWithoutApprovalReverts() public {
        address poorClient = makeAddr("poorClient");
        token.mint(poorClient, AMOUNT);
        vm.prank(poorClient);
        vm.expectRevert();
        escrow.postTask("Build a landing page", AMOUNT, WINDOW);
    }

    function testGetTaskMissingReverts() public {
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.TaskNotFound.selector, 99));
        escrow.getTask(99);
    }

    // -- claimTask --------------------------------------------------------

    function testClaimByAgent() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        AgentEscrow.Task memory t = _task(taskId);
        assertEq(t.agent, agent);
        assertEq(uint256(t.status), uint256(AgentEscrow.TaskStatus.Claimed));
    }

    function testClaimBySessionKeyResolvesToMainAddress() public {
        uint256 taskId = _postTask();
        vm.prank(sessionKey);
        escrow.claimTask(taskId);
        AgentEscrow.Task memory t = _task(taskId);
        // The task's agent is the MAIN address, never the session key.
        assertEq(t.agent, agent);
        assertTrue(t.agent != sessionKey);
    }

    function testClaimByUnregisteredReverts() public {
        uint256 taskId = _postTask();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotAgent.selector, stranger));
        escrow.claimTask(taskId);
    }

    function testClaimByDeactivatedAgentReverts() public {
        vm.prank(agent);
        registry.deactivateAgent();
        uint256 taskId = _postTask();
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotAgent.selector, agent));
        escrow.claimTask(taskId);
        // Its old session key is unauthorised too.
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotAgent.selector, sessionKey));
        escrow.claimTask(taskId);
    }

    function testDoubleClaimReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        vm.prank(otherAgent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.Claimed
            )
        );
        escrow.claimTask(taskId);
    }

    // -- submitProof ------------------------------------------------------

    function testSubmitProofSetsDeadline() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        vm.prank(agent);
        escrow.submitProof(taskId, "ipfs://proof");

        AgentEscrow.Task memory t = _task(taskId);
        assertEq(t.proofURI, "ipfs://proof");
        assertEq(uint256(t.status), uint256(AgentEscrow.TaskStatus.ProofSubmitted));
        assertEq(t.disputeDeadline, block.timestamp + WINDOW);
    }

    function testSubmitProofBySessionKey() public {
        uint256 taskId = _postTask();
        vm.prank(sessionKey);
        escrow.claimTask(taskId);
        vm.prank(sessionKey);
        escrow.submitProof(taskId, "ipfs://proof-by-session-key");
        assertEq(_task(taskId).proofURI, "ipfs://proof-by-session-key");
    }

    function testSubmitProofWrongCallerReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);

        vm.prank(otherAgent);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotAgent.selector, otherAgent));
        escrow.submitProof(taskId, "ipfs://proof");

        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotAgent.selector, client));
        escrow.submitProof(taskId, "ipfs://proof");
    }

    function testSubmitProofWhenOpenReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.Open
            )
        );
        escrow.submitProof(taskId, "ipfs://proof");
    }

    function testSubmitProofEmptyURIReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        vm.prank(agent);
        vm.expectRevert(AgentEscrow.EmptyProofURI.selector);
        escrow.submitProof(taskId, "");
    }

    // -- releaseTask ------------------------------------------------------

    function testReleaseTooEarlyReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.DisputeWindowNotOver.selector, taskId, block.timestamp + WINDOW
            )
        );
        escrow.releaseTask(taskId);
    }

    function testReleaseAfterDeadlinePaysAgentMainAddressNotSessionKey() public {
        uint256 taskId = _postClaimAndProve();
        uint256 agentBefore = token.balanceOf(agent);
        uint256 sessionBefore = token.balanceOf(sessionKey);

        vm.warp(block.timestamp + WINDOW);
        escrow.releaseTask(taskId);

        assertEq(token.balanceOf(agent), agentBefore + AMOUNT);
        assertEq(token.balanceOf(sessionKey), sessionBefore); // session key gets nothing
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(uint256(_task(taskId).status), uint256(AgentEscrow.TaskStatus.Released));
    }

    function testReleaseByAnyoneWorks() public {
        // Release is callable by anyone (even a stranger) once the window passes.
        uint256 taskId = _postClaimAndProve();
        vm.warp(block.timestamp + WINDOW + 1);
        vm.prank(stranger);
        escrow.releaseTask(taskId);
        assertEq(token.balanceOf(agent), AMOUNT);
    }

    function testDoubleReleaseReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.warp(block.timestamp + WINDOW);
        escrow.releaseTask(taskId);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.Released
            )
        );
        escrow.releaseTask(taskId);
    }

    // -- disputeTask / resolveDispute -------------------------------------

    function testDisputeInsideWindowBlocksRelease() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(client);
        escrow.disputeTask(taskId);
        assertEq(uint256(_task(taskId).status), uint256(AgentEscrow.TaskStatus.Disputed));

        vm.warp(block.timestamp + WINDOW + 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.Disputed
            )
        );
        escrow.releaseTask(taskId);
    }

    function testDisputeByNonClientReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotClient.selector, agent));
        escrow.disputeTask(taskId);
    }

    function testDisputeAfterWindowReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.warp(block.timestamp + WINDOW);
        vm.prank(client);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.DisputeWindowOver.selector, taskId, block.timestamp
            )
        );
        escrow.disputeTask(taskId);
    }

    function testResolveDisputeToAgent() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(client);
        escrow.disputeTask(taskId);
        uint256 agentBefore = token.balanceOf(agent);

        vm.prank(client);
        escrow.resolveDispute(taskId, true);

        assertEq(token.balanceOf(agent), agentBefore + AMOUNT);
        assertEq(uint256(_task(taskId).status), uint256(AgentEscrow.TaskStatus.Released));
    }

    function testResolveDisputeRefundClient() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(client);
        escrow.disputeTask(taskId);
        uint256 clientBefore = token.balanceOf(client);

        vm.prank(client);
        escrow.resolveDispute(taskId, false);

        assertEq(token.balanceOf(client), clientBefore + AMOUNT);
        assertEq(uint256(_task(taskId).status), uint256(AgentEscrow.TaskStatus.Refunded));
    }

    function testResolveDisputeByNonClientReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(client);
        escrow.disputeTask(taskId);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotClient.selector, agent));
        escrow.resolveDispute(taskId, true);
    }

    function testResolveDisputeWhenNotDisputedReverts() public {
        uint256 taskId = _postClaimAndProve();
        vm.prank(client);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.ProofSubmitted
            )
        );
        escrow.resolveDispute(taskId, true);
    }

    // -- cancelTask -------------------------------------------------------

    function testCancelRefundsClient() public {
        uint256 taskId = _postTask();
        uint256 clientBefore = token.balanceOf(client);
        vm.prank(client);
        escrow.cancelTask(taskId);
        assertEq(token.balanceOf(client), clientBefore + AMOUNT);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(uint256(_task(taskId).status), uint256(AgentEscrow.TaskStatus.Cancelled));
    }

    function testCancelClaimedTaskReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        escrow.claimTask(taskId);
        vm.prank(client);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentEscrow.WrongStatus.selector, taskId, AgentEscrow.TaskStatus.Claimed
            )
        );
        escrow.cancelTask(taskId);
    }

    function testCancelByNonClientReverts() public {
        uint256 taskId = _postTask();
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentEscrow.NotClient.selector, agent));
        escrow.cancelTask(taskId);
    }
}
