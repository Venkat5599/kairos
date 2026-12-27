import test from 'node:test';
import assert from 'node:assert/strict';
import { AbiCoder, ZeroAddress, parseEther } from 'ethers';
import { Intent, payment, skipReason } from '../src/solver';

const to = '0x6cc55F248DB629A8578722A5F1E10871F3Ae165B';
const data = (amount: string) => AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [to, parseEther(amount)]);
const limits = { minProfit: parseEther('0.005'), maxPayment: parseEther('1'), minSecondsLeft: 120n };
const intent = (over: Partial<Intent> = {}): Intent => ({
  id: '0x01', data: data('0.01'), reward: parseEther('0.02'), deadline: 1000n, status: 0n, solver: ZeroAddress, rewardToken: ZeroAddress, ...over,
});

test('decodes a payment and refuses anything else', () => {
  assert.deepEqual(payment(data('0.01')), { to, amount: parseEther('0.01') });
  assert.equal(payment('0x'), null);
  assert.equal(payment('0x' + 'ff'.repeat(64)), null);
});
test('takes a profitable open intent', () => assert.equal(skipReason(intent(), 0n, limits), null));
test('leaves the rest alone', () => {
  assert.match(skipReason(intent({ status: 2n }), 0n, limits)!, /not open/);
  assert.match(skipReason(intent({ reward: parseEther('0.014') }), 0n, limits)!, /reward too low/);
  assert.match(skipReason(intent({ data: data('2'), reward: parseEther('5') }), 0n, limits)!, /above the limit/);
  assert.match(skipReason(intent(), 900n, limits)!, /deadline/);
  assert.match(skipReason(intent({ rewardToken: to }), 0n, limits)!, /token rewards/);
  assert.match(skipReason(intent({ data: '0x' }), 0n, limits)!, /readable payment/);
});
