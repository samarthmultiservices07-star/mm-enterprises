import assert from "node:assert/strict";
import test from "node:test";
import { commissionPaise, formatInr, formatPaise, parseMoney, parsePositiveMoney, parseRate } from "./money.ts";

test("₹10,000 at 1% is ₹100 commission and ₹10,100 total", () => {
  const principal = parsePositiveMoney("10000");
  const rate = parseRate("1");
  const commission = commissionPaise(principal, rate);
  assert.equal(formatPaise(commission), "100.00");
  assert.equal(formatPaise(principal + commission), "10100.00");
  assert.equal(formatInr(principal + commission), "₹10,100.00");
});

test("ROUND_HALF_UP at the half paise", () => {
  const principal = parseMoney("100");
  const rate = parseRate("1.005");
  assert.equal(formatPaise(commissionPaise(principal, rate)), "1.01");
});

test("half-paise money input rounds half up", () => {
  assert.equal(formatPaise(parseMoney("10.005")), "10.01");
  assert.equal(formatPaise(parseMoney("10.004")), "10.00");
});

test("rate cannot exceed 100", () => {
  assert.throws(() => parseRate("100.0001"), /100%/);
  assert.equal(formatPaise(commissionPaise(parseMoney("80"), parseRate("100"))), "80.00");
});
