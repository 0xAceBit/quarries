// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AgentRegistry} from "./AgentRegistry.sol";

/// @title AgentEscrow
/// @notice Minimal escrow between a client and an AI agent, settled in tUSD8
///         on QDay Aevum testnet (chain 44005).
/// @dev Flow: client posts a funded task -> a registered agent (or its
///      session key) claims it -> the agent submits proof -> after the
///      dispute window passes with no dispute, anyone can release the funds
///      to the agent. The client can dispute inside the window and then
///      decides the outcome.
///
///      v1 arbitration is client-decided: resolveDispute() can only be called
///      by the client. A future version adds a third-party arbiter; the
///      resolve function is the single place that decision lives, so wiring
///      an arbiter in later means changing only its access control.
///
///      Payments ALWAYS go to the agent's main registered address, never to
///      a session key. The session key is only authorised for task actions
///      (claim, submit proof) and is resolved to the main address first.
///      A session key can therefore never withdraw funds.
contract AgentEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum TaskStatus {
        Open,
        Claimed,
        ProofSubmitted,
        Disputed,
        Released,
        Refunded,
        Cancelled
    }

    struct Task {
        uint256 id;
        address client;
        address agent;
        uint256 amount;
        string description;
        TaskStatus status;
        uint256 createdAt;
        string proofURI;
        uint256 disputeDeadline;
        uint256 disputeWindowSeconds;
    }

    IERC20 public immutable token;
    AgentRegistry public immutable registry;

    Task[] private _tasks;

    event TaskPosted(uint256 indexed taskId, address indexed client, uint256 amount);
    event TaskClaimed(uint256 indexed taskId, address indexed agent);
    event ProofSubmitted(uint256 indexed taskId, address indexed agent, string proofURI, uint256 disputeDeadline);
    event TaskReleased(uint256 indexed taskId, address indexed agent, uint256 amount);
    event TaskDisputed(uint256 indexed taskId, address indexed client);
    event DisputeResolved(uint256 indexed taskId, bool releaseToAgent, uint256 amount);
    event TaskCancelled(uint256 indexed taskId, address indexed client, uint256 amount);

    error ZeroAmount();
    error ZeroDisputeWindow();
    error ZeroAddress();
    error TaskNotFound(uint256 taskId);
    error WrongStatus(uint256 taskId, TaskStatus status);
    error NotClient(address caller);
    error NotAgent(address caller);
    error EmptyProofURI();
    error DisputeWindowNotOver(uint256 taskId, uint256 disputeDeadline);
    error DisputeWindowOver(uint256 taskId, uint256 disputeDeadline);

    constructor(IERC20 token_, AgentRegistry registry_) {
        if (address(token_) == address(0) || address(registry_) == address(0)) revert ZeroAddress();
        token = token_;
        registry = registry_;
    }

    /// @notice Post a task, funding it with `amount` tUSD8 pulled from the client.
    /// @dev Caller must have approved this contract for at least `amount` first.
    function postTask(string calldata description, uint256 amount, uint256 disputeWindowSeconds)
        external
        returns (uint256 taskId)
    {
        if (amount == 0) revert ZeroAmount();
        if (disputeWindowSeconds == 0) revert ZeroDisputeWindow();

        taskId = _tasks.length;
        _tasks.push(
            Task({
                id: taskId,
                client: msg.sender,
                agent: address(0),
                amount: amount,
                description: description,
                status: TaskStatus.Open,
                createdAt: block.timestamp,
                proofURI: "",
                disputeDeadline: 0,
                disputeWindowSeconds: disputeWindowSeconds
            })
        );
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit TaskPosted(taskId, msg.sender, amount);
    }

    /// @notice Claim an open task. Caller must be an ACTIVE registered agent,
    ///         or that agent's currently registered session key.
    /// @dev If the session key called, the task's agent is set to the agent's
    ///      main registered address, never the session key.
    function claimTask(uint256 taskId) external {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.Open) revert WrongStatus(taskId, task.status);
        address agent = registry.resolveAgent(msg.sender);
        if (agent == address(0)) revert NotAgent(msg.sender);
        task.agent = agent;
        task.status = TaskStatus.Claimed;
        emit TaskClaimed(taskId, agent);
    }

    /// @notice Submit proof of completion. Only the assigned agent's main
    ///         address or its registered session key, only while Claimed.
    /// @dev Starts the dispute window: disputeDeadline = now + window.
    function submitProof(uint256 taskId, string calldata proofURI) external {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.Claimed) revert WrongStatus(taskId, task.status);
        if (bytes(proofURI).length == 0) revert EmptyProofURI();
        address agent = registry.resolveAgent(msg.sender);
        if (agent == address(0) || agent != task.agent) revert NotAgent(msg.sender);
        task.proofURI = proofURI;
        task.status = TaskStatus.ProofSubmitted;
        task.disputeDeadline = block.timestamp + task.disputeWindowSeconds;
        emit ProofSubmitted(taskId, task.agent, proofURI, task.disputeDeadline);
    }

    /// @notice Release the funds to the agent. Callable by anyone, only once
    ///         proof is submitted, the dispute window has passed, and the task
    ///         was not disputed. Pays the agent's MAIN address, never a
    ///         session key.
    function releaseTask(uint256 taskId) external nonReentrant {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.ProofSubmitted) revert WrongStatus(taskId, task.status);
        if (block.timestamp < task.disputeDeadline) {
            revert DisputeWindowNotOver(taskId, task.disputeDeadline);
        }
        task.status = TaskStatus.Released;
        token.safeTransfer(task.agent, task.amount);
        emit TaskReleased(taskId, task.agent, task.amount);
    }

    /// @notice Dispute the submitted proof. Only the client, only inside the
    ///         dispute window.
    function disputeTask(uint256 taskId) external {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.ProofSubmitted) revert WrongStatus(taskId, task.status);
        if (msg.sender != task.client) revert NotClient(msg.sender);
        if (block.timestamp >= task.disputeDeadline) {
            revert DisputeWindowOver(taskId, task.disputeDeadline);
        }
        task.status = TaskStatus.Disputed;
        emit TaskDisputed(taskId, msg.sender);
    }

    /// @notice Resolve a dispute. Only the client, only while Disputed.
    /// @dev v1 arbitration is client-decided (see contract docs above).
    ///      releaseToAgent == true pays the agent, false refunds the client.
    function resolveDispute(uint256 taskId, bool releaseToAgent) external nonReentrant {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.Disputed) revert WrongStatus(taskId, task.status);
        if (msg.sender != task.client) revert NotClient(msg.sender);
        address payee;
        TaskStatus newStatus;
        if (releaseToAgent) {
            payee = task.agent;
            newStatus = TaskStatus.Released;
        } else {
            payee = task.client;
            newStatus = TaskStatus.Refunded;
        }
        task.status = newStatus;
        token.safeTransfer(payee, task.amount);
        emit DisputeResolved(taskId, releaseToAgent, task.amount);
    }

    /// @notice Cancel an open (unclaimed) task and refund the client in full.
    function cancelTask(uint256 taskId) external nonReentrant {
        Task storage task = _task(taskId);
        if (task.status != TaskStatus.Open) revert WrongStatus(taskId, task.status);
        if (msg.sender != task.client) revert NotClient(msg.sender);
        task.status = TaskStatus.Cancelled;
        token.safeTransfer(task.client, task.amount);
        emit TaskCancelled(taskId, task.client, task.amount);
    }

    function getTask(uint256 taskId) external view returns (Task memory) {
        return _task(taskId);
    }

    function taskCount() external view returns (uint256) {
        return _tasks.length;
    }

    function _task(uint256 taskId) internal view returns (Task storage) {
        if (taskId >= _tasks.length) revert TaskNotFound(taskId);
        return _tasks[taskId];
    }
}
