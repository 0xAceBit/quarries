// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";

contract AgentRegistryTest is Test {
    AgentRegistry registry;

    address agent = makeAddr("agent");
    address sessionKey = makeAddr("sessionKey");
    address otherAgent = makeAddr("otherAgent");
    address stranger = makeAddr("stranger");

    function setUp() public {
        registry = new AgentRegistry();
    }

    function testRegisterAgent() public {
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);

        assertTrue(registry.isActiveAgent(agent));
        assertEq(registry.agentName(agent), "alhadjiace");
        assertEq(registry.sessionKeyOf(agent), sessionKey);
        assertEq(registry.agentOfSessionKey(sessionKey), agent);
        assertEq(registry.resolveAgent(agent), agent);
        assertEq(registry.resolveAgent(sessionKey), agent);
    }

    function testRegisterEmitsEvent() public {
        vm.expectEmit(true, false, true, true, address(registry));
        emit AgentRegistry.AgentRegistered(agent, "alhadjiace", sessionKey);
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);
    }

    function testDoubleRegisterReverts() public {
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.AlreadyRegistered.selector, agent));
        registry.registerAgent("alhadjiace", sessionKey);
    }

    function testRegisterZeroSessionKeyReverts() public {
        vm.prank(agent);
        vm.expectRevert(AgentRegistry.ZeroSessionKey.selector);
        registry.registerAgent("alhadjiace", address(0));
    }

    function testRegisterEmptyNameReverts() public {
        vm.prank(agent);
        vm.expectRevert(AgentRegistry.EmptyName.selector);
        registry.registerAgent("", sessionKey);
    }

    function testSessionKeyInUseByAnotherAgentReverts() public {
        vm.prank(agent);
        registry.registerAgent("agent-one", sessionKey);
        vm.prank(otherAgent);
        vm.expectRevert(
            abi.encodeWithSelector(AgentRegistry.SessionKeyInUse.selector, sessionKey, agent)
        );
        registry.registerAgent("agent-two", sessionKey);
    }

    function testUpdateSessionKey() public {
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);
        address newKey = makeAddr("newKey");

        vm.prank(agent);
        registry.updateSessionKey(newKey);

        assertEq(registry.sessionKeyOf(agent), newKey);
        assertEq(registry.agentOfSessionKey(newKey), agent);
        assertEq(registry.agentOfSessionKey(sessionKey), address(0));
        assertEq(registry.resolveAgent(sessionKey), address(0));
        assertEq(registry.resolveAgent(newKey), agent);
    }

    function testUpdateSessionKeyByUnregisteredReverts() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.NotRegistered.selector, stranger));
        registry.updateSessionKey(sessionKey);
    }

    function testSessionKeyCannotChangeRegistration() public {
        // The session key is only authorised for task actions, never for
        // changing the registration. It is not itself a registered agent,
        // so update/deactivate from it must revert.
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);

        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.NotRegistered.selector, sessionKey));
        registry.updateSessionKey(makeAddr("attackerKey"));

        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.NotRegistered.selector, sessionKey));
        registry.deactivateAgent();
    }

    function testDeactivateAndReregister() public {
        vm.prank(agent);
        registry.registerAgent("alhadjiace", sessionKey);

        vm.prank(agent);
        registry.deactivateAgent();

        assertFalse(registry.isActiveAgent(agent));
        assertEq(registry.agentOfSessionKey(sessionKey), address(0));
        assertEq(registry.resolveAgent(agent), address(0));
        assertEq(registry.resolveAgent(sessionKey), address(0));

        // Deactivated agent cannot update its key while inactive.
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.NotActive.selector, agent));
        registry.updateSessionKey(makeAddr("newKey"));

        // Re-registration after deactivation is allowed.
        address newKey = makeAddr("newKey");
        vm.prank(agent);
        registry.registerAgent("alhadjiace-v2", newKey);
        assertTrue(registry.isActiveAgent(agent));
        assertEq(registry.agentName(agent), "alhadjiace-v2");
        assertEq(registry.sessionKeyOf(agent), newKey);
    }

    function testDeactivateUnregisteredReverts() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(AgentRegistry.NotRegistered.selector, stranger));
        registry.deactivateAgent();
    }

    function testResolveAgentStrangerReturnsZero() public {
        assertEq(registry.resolveAgent(stranger), address(0));
        assertFalse(registry.isActiveAgent(stranger));
        assertEq(registry.sessionKeyOf(stranger), address(0));
        assertEq(registry.agentName(stranger), "");
    }
}
