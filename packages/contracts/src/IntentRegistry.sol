// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IIntent} from "./interfaces/IIntent.sol";
import {ISolver} from "./interfaces/ISolver.sol";
import {IntentLib} from "./libraries/IntentLib.sol";
import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "openzeppelin-contracts/contracts/utils/Pausable.sol";
import {Ownable} from "openzeppelin-contracts/contracts/access/Ownable.sol";
import {IERC20} from "openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";
import {Address} from "openzeppelin-contracts/contracts/utils/Address.sol";
import {SafeERC20} from "openzeppelin-contracts/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title IntentRegistry
 * @notice Escrows a reward for a native-token payment and pays it to the solver that makes the payment
 * @dev `data` is abi.encode(address recipient, uint256 amount). completeIntent forwards the payment
 *      itself, so an intent can only be Completed if its recipient was paid. `description` is display text.
 */
contract IntentRegistry is IIntent, ISolver, ReentrancyGuard, Pausable, Ownable {
    using IntentLib for IIntent.Intent;
    using IntentLib for IIntent.IntentParams;
    using SafeERC20 for IERC20;

    // State variables
    mapping(bytes32 => Intent) public intents;
    mapping(address => uint256) public userNonces;
    mapping(address => SolverInfo) public solvers;
    mapping(address => uint256) public pendingRewards;
    mapping(address => bool) public supportedTokens; // Supported ERC20 tokens

    bytes32[] public intentIds;
    uint256 public constant MIN_STAKE = 1 ether;
    uint256 public constant SLASH_AMOUNT = 0.1 ether;
    /// @notice How long after the deadline a claimed intent stays with its solver
    uint256 public constant GRACE_PERIOD = 10 minutes;
    uint256 private constant REFUND_GAS = 50_000;

    /// @notice Intents a solver has claimed and not yet finished
    mapping(address => uint256) public activeClaims;

    event IntentReclaimed(bytes32 indexed intentId, address indexed creator, address indexed solver);
    event RefundCredited(address indexed account, uint256 amount);

    // Modifiers
    modifier onlyActiveSolver() {
        require(solvers[msg.sender].isActive, "Not an active solver");
        _;
    }

    modifier intentExists(bytes32 intentId) {
        require(intents[intentId].creator != address(0), "Intent does not exist");
        _;
    }

    constructor() Ownable(msg.sender) {
        // Initialize with deployer as owner
    }

    /**
     * @notice Create a new intent
     * @param params Intent parameters
     * @return intentId Unique identifier for the created intent
     */
    function createIntent(
        IntentParams calldata params
    ) external payable whenNotPaused returns (bytes32 intentId) {
        require(params.validateIntentParams(), "Invalid intent parameters");
        (address recipient, uint256 amount) = IntentLib.decodePayment(params.data);
        require(recipient != address(0) && recipient != address(this), "Invalid recipient");
        require(amount > 0, "Invalid amount");

        // Handle native token (address(0)) or ERC20 token
        if (params.rewardToken == address(0)) {
            require(msg.value == params.reward, "Reward mismatch");
        } else {
            require(supportedTokens[params.rewardToken], "Token not supported");
            require(msg.value == 0, "Do not send native token with ERC20 intent");
            // Transfer ERC20 tokens from creator to contract
            IERC20(params.rewardToken).safeTransferFrom(msg.sender, address(this), params.reward);
        }

        intentId = IntentLib.generateIntentId(msg.sender, userNonces[msg.sender]++);

        intents[intentId] = Intent({
            id: intentId,
            creator: msg.sender,
            description: params.description,
            data: params.data,
            reward: params.reward,
            deadline: params.deadline,
            status: IntentStatus.Pending,
            solver: address(0),
            createdAt: block.timestamp,
            executedAt: 0,
            rewardToken: params.rewardToken
        });

        intentIds.push(intentId);

        emit IntentCreated(
            intentId,
            msg.sender,
            params.description,
            params.reward,
            params.deadline
        );

        return intentId;
    }

    /**
     * @notice Solver claims an intent for execution
     * @param intentId Intent to execute
     */
    function executeIntent(
        bytes32 intentId
    ) external onlyActiveSolver whenNotPaused intentExists(intentId) {
        Intent storage intent = intents[intentId];
        require(intent.isExecutable(), "Intent not executable");
        require(solvers[msg.sender].stake >= SLASH_AMOUNT, "Stake too low");

        intent.status = IntentStatus.Executing;
        intent.solver = msg.sender;
        activeClaims[msg.sender]++;

        emit IntentExecuting(intentId, msg.sender);
    }

    /**
     * @notice Pay the recipient and earn the reward, in one transaction
     * @param intentId Intent identifier
     * @param result Optional solver note, emitted in the event
     */
    function completeIntent(
        bytes32 intentId,
        bytes calldata result
    ) external payable onlyActiveSolver nonReentrant intentExists(intentId) {
        Intent storage intent = intents[intentId];
        require(intent.status == IntentStatus.Executing, "Intent not executing");
        require(intent.solver == msg.sender, "Not the assigned solver");
        (address recipient, uint256 amount) = IntentLib.decodePayment(intent.data);
        require(msg.value == amount, "Wrong payment amount");

        intent.status = IntentStatus.Completed;
        intent.executedAt = block.timestamp;
        activeClaims[msg.sender]--;
        solvers[msg.sender].totalExecuted++;
        solvers[msg.sender].reputation += 10;

        if (intent.rewardToken == address(0)) {
            pendingRewards[msg.sender] += intent.reward;
        } else {
            IERC20(intent.rewardToken).safeTransfer(msg.sender, intent.reward);
        }
        Address.sendValue(payable(recipient), amount);

        emit IntentCompleted(intentId, msg.sender, result);
    }

    /**
     * @notice Give up on a claimed intent. The creator gets the reward back plus the solver's penalty
     * @param intentId Intent identifier
     * @param reason Failure reason
     */
    function failIntent(
        bytes32 intentId,
        string calldata reason
    ) external onlyActiveSolver nonReentrant intentExists(intentId) {
        Intent storage intent = intents[intentId];
        require(intent.status == IntentStatus.Executing, "Intent not executing");
        require(intent.solver == msg.sender, "Not the assigned solver");
        _failAndRefund(intentId, intent, reason);
    }

    /**
     * @notice Take back an intent whose solver never finished it
     * @param intentId Intent identifier
     */
    function reclaimIntent(bytes32 intentId) external nonReentrant intentExists(intentId) {
        Intent storage intent = intents[intentId];
        require(intent.creator == msg.sender, "Not intent creator");
        require(intent.status == IntentStatus.Executing, "Intent not executing");
        require(block.timestamp > intent.deadline + GRACE_PERIOD, "Solver still has time");
        address solver = intent.solver;
        _failAndRefund(intentId, intent, "Solver timed out");
        emit IntentReclaimed(intentId, msg.sender, solver);
    }

    /**
     * @notice Cancel an unclaimed intent and get the whole reward back. Works while paused
     * @param intentId Intent to cancel
     */
    function cancelIntent(bytes32 intentId) external nonReentrant intentExists(intentId) {
        Intent storage intent = intents[intentId];
        require(intent.creator == msg.sender, "Not intent creator");
        require(intent.status == IntentStatus.Pending, "Cannot cancel");

        intent.status = IntentStatus.Cancelled;
        _refund(intent, 0);

        emit IntentCancelled(intentId, msg.sender);
    }

    function _failAndRefund(bytes32 intentId, Intent storage intent, string memory reason) private {
        address solver = intent.solver;
        intent.status = IntentStatus.Failed;
        activeClaims[solver]--;

        SolverInfo storage info = solvers[solver];
        info.totalFailed++;
        uint256 penalty = info.stake < SLASH_AMOUNT ? info.stake : SLASH_AMOUNT;
        info.stake -= penalty;
        if (penalty > 0) emit SolverSlashed(solver, penalty, reason);

        _refund(intent, penalty);
        emit IntentFailed(intentId, solver, reason);
    }

    /// @dev Native refunds that a contract creator rejects are credited, so it cannot block its solver.
    function _refund(Intent storage intent, uint256 extra) private {
        uint256 amount = extra;
        if (intent.rewardToken == address(0)) {
            amount += intent.reward;
        } else {
            IERC20(intent.rewardToken).safeTransfer(intent.creator, intent.reward);
        }
        if (amount == 0) return;
        address creator = intent.creator;
        (bool sent, ) = payable(creator).call{value: amount, gas: REFUND_GAS}("");
        if (!sent) {
            pendingRewards[creator] += amount;
            emit RefundCredited(creator, amount);
        }
    }

    /**
     * @notice Register as a solver
     */
    function registerSolver() external payable override whenNotPaused {
        require(!solvers[msg.sender].isActive, "Already registered");
        require(msg.value >= MIN_STAKE, "Insufficient stake");

        solvers[msg.sender] = SolverInfo({
            solverAddress: msg.sender,
            stake: msg.value,
            reputation: 0,
            totalExecuted: 0,
            totalFailed: 0,
            isActive: true,
            registeredAt: block.timestamp
        });

        emit SolverRegistered(msg.sender, msg.value);
    }

    /**
     * @notice Deregister as a solver
     */
    function deregisterSolver() external override nonReentrant {
        require(solvers[msg.sender].isActive, "Not registered");
        require(activeClaims[msg.sender] == 0, "Finish claimed intents first");

        uint256 stake = solvers[msg.sender].stake;
        solvers[msg.sender].isActive = false;
        solvers[msg.sender].stake = 0;
        if (stake > 0) Address.sendValue(payable(msg.sender), stake);

        emit SolverDeregistered(msg.sender);
    }

    /**
     * @notice Claim accumulated rewards
     * @dev The intent id argument is unused and kept for interface compatibility
     */
    function claimReward(bytes32) external override nonReentrant {
        uint256 reward = pendingRewards[msg.sender];
        require(reward > 0, "No rewards to claim");

        pendingRewards[msg.sender] = 0;
        Address.sendValue(payable(msg.sender), reward);

        emit RewardClaimed(msg.sender, reward);
    }

    /**
     * @notice Get intent details
     * @param intentId Intent identifier
     * @return Intent struct
     */
    function getIntent(bytes32 intentId) external view returns (Intent memory) {
        return intents[intentId];
    }

    /**
     * @notice Get solver information
     * @param solver Solver address
     * @return SolverInfo struct
     */
    function getSolverInfo(
        address solver
    ) external view override returns (SolverInfo memory) {
        return solvers[solver];
    }

    /**
     * @notice Get all intent IDs
     * @return Array of intent IDs
     */
    function getAllIntentIds() external view returns (bytes32[] memory) {
        return intentIds;
    }

    /**
     * @notice Get pending intents count
     * @return count Number of pending intents
     */
    function getPendingIntentsCount() external view returns (uint256 count) {
        for (uint256 i = 0; i < intentIds.length; i++) {
            if (intents[intentIds[i]].status == IntentStatus.Pending) {
                count++;
            }
        }
    }

    /**
     * @notice Pause contract (emergency only)
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause contract
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice Add a supported ERC20 token for rewards
     * @param token Token address to add
     */
    function addSupportedToken(address token) external onlyOwner {
        require(token != address(0), "Invalid token address");
        supportedTokens[token] = true;
    }

    /**
     * @notice Remove a supported ERC20 token
     * @param token Token address to remove
     */
    function removeSupportedToken(address token) external onlyOwner {
        supportedTokens[token] = false;
    }

    /**
     * @notice Check if a token is supported
     * @param token Token address to check
     * @return bool True if token is supported
     */
    function isTokenSupported(address token) external view returns (bool) {
        return token == address(0) || supportedTokens[token];
    }
}
