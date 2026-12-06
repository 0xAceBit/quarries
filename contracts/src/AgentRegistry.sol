// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AgentRegistry
/// @notice On-chain identity registry for AI agents on QDay Aevum testnet.
///         The official ERC-8004 registry is closed for this challenge, so
///         agent identity lives here.
/// @dev An agent is an EOA (the agent's main address). Each agent registers
///      a human-readable name and a session key: a separate address the agent
///      uses for day-to-day task actions (claim, submit proof).
///
///      The session key is deliberately weak by design:
///      - It can NEVER withdraw funds. AgentEscrow only ever pays the agent's
///        main registered address, never the session key.
///      - It can NEVER change the registration (no updateSessionKey, no
///        deactivateAgent). Only the agent's own main EOA can do that.
///      - It is only authorised for task actions on AgentEscrow, which
///        resolves a session-key caller back to the main address via
///        resolveAgent() and then pays / attributes everything to that
///        main address.
contract AgentRegistry {
    struct Agent {
        string name;
        address sessionKey;
        bool active;
        bool exists;
    }

    mapping(address agent => Agent) private _agents;
    /// @dev session key => main agent address, only while that agent is active.
    mapping(address sessionKey => address agent) private _sessionKeyOwner;

    event AgentRegistered(address indexed agent, string name, address indexed sessionKey);
    event SessionKeyUpdated(address indexed agent, address indexed oldSessionKey, address indexed newSessionKey);
    event AgentDeactivated(address indexed agent);

    error AlreadyRegistered(address agent);
    error NotRegistered(address agent);
    error NotActive(address agent);
    error ZeroSessionKey();
    error EmptyName();
    error SessionKeyInUse(address sessionKey, address owner);

    /// @notice Register the caller as an agent with a name and a session key.
    /// @dev One active registration per EOA. Re-registration is allowed only
    ///      after deactivation (see deactivateAgent).
    function registerAgent(string calldata name, address sessionKey) external {
        if (_agents[msg.sender].active) revert AlreadyRegistered(msg.sender);
        if (bytes(name).length == 0) revert EmptyName();
        if (sessionKey == address(0)) revert ZeroSessionKey();
        address owner = _sessionKeyOwner[sessionKey];
        if (owner != address(0) && owner != msg.sender) revert SessionKeyInUse(sessionKey, owner);

        _agents[msg.sender] = Agent({name: name, sessionKey: sessionKey, active: true, exists: true});
        _sessionKeyOwner[sessionKey] = msg.sender;
        emit AgentRegistered(msg.sender, name, sessionKey);
    }

    /// @notice Rotate the caller's session key. Only the agent's own main EOA.
    function updateSessionKey(address newSessionKey) external {
        Agent storage agent = _agents[msg.sender];
        if (!agent.exists) revert NotRegistered(msg.sender);
        if (!agent.active) revert NotActive(msg.sender);
        if (newSessionKey == address(0)) revert ZeroSessionKey();
        address owner = _sessionKeyOwner[newSessionKey];
        if (owner != address(0) && owner != msg.sender) revert SessionKeyInUse(newSessionKey, owner);

        address oldSessionKey = agent.sessionKey;
        if (oldSessionKey != address(0)) delete _sessionKeyOwner[oldSessionKey];
        agent.sessionKey = newSessionKey;
        _sessionKeyOwner[newSessionKey] = msg.sender;
        emit SessionKeyUpdated(msg.sender, oldSessionKey, newSessionKey);
    }

    /// @notice Deactivate the caller's registration. The session key stops
    ///         being authorised immediately. Re-registration is allowed after.
    function deactivateAgent() external {
        Agent storage agent = _agents[msg.sender];
        if (!agent.exists) revert NotRegistered(msg.sender);
        if (!agent.active) revert NotActive(msg.sender);
        agent.active = false;
        if (agent.sessionKey != address(0)) delete _sessionKeyOwner[agent.sessionKey];
        emit AgentDeactivated(msg.sender);
    }

    /// @notice Resolve a caller to the agent main address it acts for.
    /// @dev Returns the caller itself when it is an active agent, otherwise
    ///      the active agent that owns the caller as its session key.
    ///      Returns address(0) when the caller is neither.
    function resolveAgent(address caller) external view returns (address) {
        if (_agents[caller].active) return caller;
        return _sessionKeyOwner[caller];
    }

    /// @notice The main agent address that owns `sessionKey`, or address(0).
    function agentOfSessionKey(address sessionKey) external view returns (address) {
        return _sessionKeyOwner[sessionKey];
    }

    function isActiveAgent(address agent) external view returns (bool) {
        return _agents[agent].active;
    }

    function sessionKeyOf(address agent) external view returns (address) {
        return _agents[agent].sessionKey;
    }

    function agentName(address agent) external view returns (string memory) {
        return _agents[agent].name;
    }
}
