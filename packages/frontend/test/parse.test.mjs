import test from "node:test";
import assert from "node:assert/strict";
import { parseIntent, stageOf } from "../src/lib/parse.ts";

const A = "0x6cc55F248DB629A8578722A5F1E10871F3Ae165B";

test("reads send and transfer", () => {
  for (const verb of ["send", "Transfer"]) {
    const p = parseIntent(`${verb} 0.01 pas to ${A}`);
    assert.deepEqual(p, { ok: true, kind: "send", amount: 10n ** 16n, to: A });
  }
});
test("refuses the 39-character example address the old terminal shipped with", () => {
  const p = parseIntent("send 0.01 PAS to 0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb");
  assert.equal(p.ok, false);
  assert.match(p.reason, /has 39 characters/);
});
test("refuses a mistyped checksum, accepts all-lowercase", () => {
  assert.match(parseIntent(`send 1 PAS to ${A.replace("6cc55F", "6cc55f")}`).reason, /checksum/);
  assert.equal(parseIntent(`send 1 PAS to ${A.toLowerCase()}`).ok, true);
});
test("refuses zero, junk, too many decimals, and bridging", () => {
  assert.match(parseIntent(`send 0 PAS to ${A}`).reason, /above zero/);
  assert.match(parseIntent("pay alice").reason, /Use the form/);
  assert.match(parseIntent(`send 0.${"1".repeat(19)} PAS to ${A}`).reason, /18 decimals/);
  assert.match(parseIntent(`Bridge 0.05 PAS to Polkadot ${A}`).reason, /Bridging/);
  assert.match(parseIntent("").reason, /Write what/);
});
test("a pending intent past its deadline is expired, not open", () => {
  assert.equal(stageOf(0, 100, 100), "open");
  assert.equal(stageOf(0, 100, 101), "expired");
  assert.deepEqual([1, 2, 3, 4].map((s) => stageOf(s, 0, 1)), ["working", "done", "failed", "cancelled"]);
});
