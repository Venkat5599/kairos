// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IntentRegistry} from "../src/IntentRegistry.sol";
import {IIntent} from "../src/interfaces/IIntent.sol";
import {ISolver} from "../src/interfaces/ISolver.sol";
import {MockUSDC} from "../src/tokens/MockUSDC.sol";

contract Rejector {
    IntentRegistry immutable registry;
    bool public open;

    constructor(IntentRegistry r) { registry = r; }
    function create(IIntent.IntentParams calldata p) external payable returns (bytes32) {
        return registry.createIntent{value: msg.value}(p);
    }
    function collect() external { open = true; registry.claimReward(0); }
    receive() external payable { require(open, "closed"); }
}

contract Reenterer {
    IntentRegistry immutable registry;
    bytes32 public id;
    bool public blocked;

    constructor(IntentRegistry r) { registry = r; }
    function register() external payable { registry.registerSolver{value: msg.value}(); }
    function run(bytes32 i) external payable {
        id = i;
        registry.executeIntent(i);
        registry.completeIntent{value: msg.value}(i, "");
    }
    receive() external payable {
        try registry.claimReward(0) { } catch { blocked = true; }
    }
}

contract IntentRegistryTest is Test {
    IntentRegistry registry;
    address user = makeAddr("user");
    address solver = makeAddr("solver");
    address other = makeAddr("other");
    address payable recipient = payable(makeAddr("recipient"));
    uint256 constant PAY = 0.01 ether;
    uint256 constant REWARD = 0.03 ether;

    function setUp() public {
        registry = new IntentRegistry();
        vm.deal(user, 100 ether);
        vm.deal(solver, 100 ether);
        vm.deal(other, 100 ether);
    }

    function _params(address to, uint256 amount, uint256 reward) internal view returns (IIntent.IntentParams memory) {
        return IIntent.IntentParams("send 0.01 PAS", abi.encode(to, amount), reward, block.timestamp + 1 hours, address(0));
    }

    function _create() internal returns (bytes32) {
        vm.prank(user);
        return registry.createIntent{value: REWARD}(_params(recipient, PAY, REWARD));
    }

    function _register(address who) internal {
        vm.prank(who);
        registry.registerSolver{value: 1 ether}();
    }

    function _claimed() internal returns (bytes32 id) {
        id = _create();
        _register(solver);
        vm.prank(solver);
        registry.executeIntent(id);
    }

    function _status(bytes32 id) internal view returns (IIntent.IntentStatus) {
        return registry.getIntent(id).status;
    }

    function test_FullLifecycle() public {
        bytes32 id = _claimed();
        vm.prank(solver);
        registry.completeIntent{value: PAY}(id, "");
        assertEq(recipient.balance, PAY);
        assertEq(registry.pendingRewards(solver), REWARD);
        assertTrue(_status(id) == IIntent.IntentStatus.Completed);

        uint256 before = solver.balance;
        vm.startPrank(solver);
        registry.claimReward(id);
        registry.deregisterSolver();
        vm.stopPrank();
        assertEq(solver.balance - before, REWARD + 1 ether);
        assertEq(address(registry).balance, 0);
    }

    function test_CompleteRequiresExactPayment() public {
        bytes32 id = _claimed();
        vm.startPrank(solver);
        vm.expectRevert("Wrong payment amount");
        registry.completeIntent(id, "fake hash");
        vm.expectRevert("Wrong payment amount");
        registry.completeIntent{value: PAY + 1}(id, "");
    }

    function test_OnlyAssignedSolverCompletesOrFails() public {
        bytes32 id = _claimed();
        _register(other);
        vm.startPrank(other);
        vm.expectRevert("Not the assigned solver");
        registry.completeIntent{value: PAY}(id, "");
        vm.expectRevert("Not the assigned solver");
        registry.failIntent(id, "x");
    }

    function test_RepeatedCompletionsNeverPayMoreThanEscrow() public {
        _register(solver);
        for (uint256 i; i < 15; i++) {
            bytes32 id = _create();
            vm.startPrank(solver);
            registry.executeIntent(id);
            registry.completeIntent{value: PAY}(id, "");
            vm.stopPrank();
        }
        assertEq(registry.pendingRewards(solver), 15 * REWARD);
        assertEq(address(registry).balance, 15 * REWARD + 1 ether);
    }

    function test_FailRefundsCreatorWithPenalty() public {
        bytes32 id = _claimed();
        uint256 before = user.balance;
        vm.prank(solver);
        registry.failIntent(id, "no funds");
        assertEq(user.balance - before, REWARD + 0.1 ether);
        ISolver.SolverInfo memory s = registry.getSolverInfo(solver);
        assertEq(s.stake, 0.9 ether);
        assertEq(s.totalFailed, 1);
        assertTrue(_status(id) == IIntent.IntentStatus.Failed);
    }

    function test_ReclaimOnlyAfterGrace() public {
        bytes32 id = _claimed();
        uint256 end = registry.getIntent(id).deadline + registry.GRACE_PERIOD();
        vm.warp(end);
        vm.prank(user);
        vm.expectRevert("Solver still has time");
        registry.reclaimIntent(id);

        vm.warp(end + 1);
        vm.prank(other);
        vm.expectRevert("Not intent creator");
        registry.reclaimIntent(id);

        uint256 before = user.balance;
        vm.prank(user);
        registry.reclaimIntent(id);
        assertEq(user.balance - before, REWARD + 0.1 ether);
    }

    function test_SolverCannotLeaveWithOpenClaim() public {
        _claimed();
        vm.prank(solver);
        vm.expectRevert("Finish claimed intents first");
        registry.deregisterSolver();
    }

    function test_SolverWithoutStakeCannotClaim() public {
        _register(solver);
        for (uint256 i; i < 10; i++) {
            bytes32 id = _create();
            vm.startPrank(solver);
            registry.executeIntent(id);
            registry.failIntent(id, "x");
            vm.stopPrank();
        }
        bytes32 last = _create();
        vm.prank(solver);
        vm.expectRevert("Stake too low");
        registry.executeIntent(last);
    }

    function test_CancelRefundsEvenWhilePausedAndExpired() public {
        bytes32 id = _create();
        registry.pause();
        vm.warp(block.timestamp + 2 hours);
        uint256 before = user.balance;
        vm.prank(user);
        registry.cancelIntent(id);
        assertEq(user.balance - before, REWARD);
        vm.prank(user);
        vm.expectRevert("Cannot cancel");
        registry.cancelIntent(id);
    }

    function test_CannotCancelClaimedOrForeignIntent() public {
        bytes32 id = _create();
        vm.prank(other);
        vm.expectRevert("Not intent creator");
        registry.cancelIntent(id);
        _register(solver);
        vm.prank(solver);
        registry.executeIntent(id);
        vm.prank(user);
        vm.expectRevert("Cannot cancel");
        registry.cancelIntent(id);
    }

    function test_CannotClaimExpiredOrTwiceOrPaused() public {
        bytes32 id = _create();
        _register(solver);
        registry.pause();
        vm.prank(solver);
        vm.expectRevert();
        registry.executeIntent(id);
        registry.unpause();
        vm.startPrank(solver);
        registry.executeIntent(id);
        vm.expectRevert("Intent not executable");
        registry.executeIntent(id);
        vm.stopPrank();
        bytes32 late = _create();
        vm.warp(block.timestamp + 2 hours);
        vm.prank(solver);
        vm.expectRevert("Intent not executable");
        registry.executeIntent(late);
    }

    function test_ClaimedWorkCanFinishWhilePaused() public {
        bytes32 id = _claimed();
        registry.pause();
        vm.prank(solver);
        registry.completeIntent{value: PAY}(id, "");
        assertEq(recipient.balance, PAY);
    }

    function test_CreateRejectsBadInput() public {
        IIntent.IntentParams memory p = _params(recipient, PAY, REWARD);
        vm.startPrank(user);
        vm.expectRevert("Reward mismatch");
        registry.createIntent{value: REWARD + 1}(p);
        p.data = "";
        vm.expectRevert("Invalid payment data");
        registry.createIntent{value: REWARD}(p);
        vm.expectRevert("Invalid recipient");
        registry.createIntent{value: REWARD}(_params(address(0), PAY, REWARD));
        vm.expectRevert("Invalid recipient");
        registry.createIntent{value: REWARD}(_params(address(registry), PAY, REWARD));
        vm.expectRevert("Invalid amount");
        registry.createIntent{value: REWARD}(_params(recipient, 0, REWARD));
        vm.expectRevert("Invalid intent parameters");
        registry.createIntent(_params(recipient, PAY, 0));
    }

    function test_RegisterRules() public {
        vm.startPrank(solver);
        vm.expectRevert("Insufficient stake");
        registry.registerSolver{value: 0.99 ether}();
        registry.registerSolver{value: 1 ether}();
        vm.expectRevert("Already registered");
        registry.registerSolver{value: 1 ether}();
    }

    function test_RejectingCreatorCannotBlockSolver() public {
        Rejector creator = new Rejector(registry);
        bytes32 id = creator.create{value: REWARD}(_params(recipient, PAY, REWARD));
        _register(solver);
        vm.startPrank(solver);
        registry.executeIntent(id);
        registry.failIntent(id, "x");
        registry.deregisterSolver();
        vm.stopPrank();
        assertEq(registry.pendingRewards(address(creator)), REWARD + 0.1 ether);
        creator.collect();
        assertEq(address(creator).balance, REWARD + 0.1 ether);
        assertEq(address(registry).balance, 0);
    }

    function test_RecipientCannotReenter() public {
        Reenterer r = new Reenterer(registry);
        r.register{value: 1 ether}();
        vm.prank(user);
        bytes32 id = registry.createIntent{value: REWARD}(_params(address(r), PAY, REWARD));
        r.run{value: PAY}(id);
        assertTrue(r.blocked());
        assertEq(registry.pendingRewards(address(r)), REWARD);
    }

    function test_Erc20Reward() public {
        MockUSDC token = new MockUSDC();
        registry.addSupportedToken(address(token));
        deal(address(token), user, 100);
        IIntent.IntentParams memory p = _params(recipient, PAY, 60);
        p.rewardToken = address(token);
        vm.startPrank(user);
        token.approve(address(registry), 60);
        bytes32 id = registry.createIntent(p);
        vm.stopPrank();
        _register(solver);
        vm.startPrank(solver);
        registry.executeIntent(id);
        registry.completeIntent{value: PAY}(id, "");
        assertEq(token.balanceOf(solver), 60);
    }

    function test_AdminIsOwnerOnly() public {
        vm.startPrank(user);
        vm.expectRevert();
        registry.pause();
        vm.expectRevert();
        registry.addSupportedToken(address(1));
    }

    function testFuzz_BalanceAlwaysCoversLiabilities(uint96 pay, uint96 reward, bool fails) public {
        pay = uint96(bound(pay, 1, 10 ether));
        reward = uint96(bound(reward, 1, 10 ether));
        vm.prank(user);
        bytes32 id = registry.createIntent{value: reward}(_params(recipient, pay, reward));
        _register(solver);
        vm.startPrank(solver);
        registry.executeIntent(id);
        if (fails) registry.failIntent(id, "x");
        else registry.completeIntent{value: pay}(id, "");
        vm.stopPrank();
        assertEq(address(registry).balance, registry.pendingRewards(solver) + registry.getSolverInfo(solver).stake);
        assertEq(recipient.balance, fails ? 0 : pay);
    }
}
