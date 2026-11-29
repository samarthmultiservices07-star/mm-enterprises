import assert from "node:assert/strict";
import test from "node:test";
import { financialYear, resolveRange } from "./dates.ts";
import {
  applyBusinessCollection,
  applyBusinessPayout,
  applyCustomerCollection,
  applyCustomerPayout,
  businessFirstCollectionLines,
  businessFirstPayoutLines,
  customerFirstCollectionLines,
  customerFirstPayoutLines,
  dueCreateLines,
  dueSettleLines,
  nextCommissionStatus,
  nextStatus,
  openingLines,
  priceTransaction,
  transferLines,
  type TxnBooks,
} from "./journals.ts";
import { formatPaise, parseMoney, parseRate } from "./money.ts";

function empty(principal: bigint, commission: bigint): TxnBooks {
  return {
    principal,
    commission,
    collected: 0n,
    paidOut: 0n,
    held: 0n,
    receivable: 0n,
    commissionRecognized: 0n,
  };
}

function net(lines: { key: string; debit: bigint; credit: bigint }[]) {
  const map = new Map<string, bigint>();
  for (const line of lines) {
    map.set(line.key, (map.get(line.key) ?? 0n) + line.debit - line.credit);
  }
  return map;
}

test("customer first ₹10,100 collection then ₹10,000 payout", () => {
  const priced = priceTransaction(parseMoney("10000"), parseRate("1"));
  assert.equal(formatPaise(priced.commission), "100.00");
  let books = empty(parseMoney("10000"), priced.commission);
  const collection = customerFirstCollectionLines(books, parseMoney("10100"));
  books = applyCustomerCollection(books, parseMoney("10100"));
  const payout = customerFirstPayoutLines(books, parseMoney("10000"));
  books = applyCustomerPayout(books, parseMoney("10000"));
  const effect = net([...collection, ...payout]);
  assert.equal(formatPaise(effect.get("ASSET") ?? 0n), "100.00");
  assert.equal(formatPaise(effect.get("COMMISSION") ?? 0n), "-100.00");
  assert.equal(effect.get("FUNDS") ?? 0n, 0n);
  assert.equal(nextStatus(books), "COMPLETED");
  assert.equal(nextCommissionStatus(books), "COLLECTED");
});

test("partial collection funds principal before commission", () => {
  let books = empty(parseMoney("10000"), parseMoney("100"));
  const first = customerFirstCollectionLines(books, parseMoney("5000"));
  assert.equal(first.find((line) => line.key === "FUNDS")?.credit, parseMoney("5000"));
  assert.equal(first.some((line) => line.key === "COMMISSION"), false);
  books = applyCustomerCollection(books, parseMoney("5000"));
  assert.equal(nextCommissionStatus(books), "EXPECTED");
  const second = customerFirstCollectionLines(books, parseMoney("5100"));
  assert.equal(second.find((line) => line.key === "COMMISSION")?.credit, parseMoney("100"));
  books = applyCustomerCollection(books, parseMoney("5100"));
  assert.equal(nextCommissionStatus(books), "COLLECTED");
  assert.equal(nextStatus(books), "PARTIALLY_PAID");
});

test("business first matches the receivable example", () => {
  let books = empty(parseMoney("10000"), parseMoney("100"));
  const payout = businessFirstPayoutLines(books, parseMoney("10000"), "ON_SERVICE");
  books = applyBusinessPayout(books, parseMoney("10000"), "ON_SERVICE");
  assert.equal(payout.find((line) => line.key === "RECEIVABLE")?.debit, parseMoney("10100"));
  assert.equal(payout.find((line) => line.key === "COMMISSION")?.credit, parseMoney("100"));
  assert.equal(nextCommissionStatus(books), "EARNED");
  const collection = businessFirstCollectionLines(books, parseMoney("10100"));
  books = applyBusinessCollection(books, parseMoney("10100"));
  assert.equal(collection.find((line) => line.key === "RECEIVABLE")?.credit, parseMoney("10100"));
  assert.equal(books.receivable, 0n);
  assert.equal(nextStatus(books), "COMPLETED");
  assert.equal(nextCommissionStatus(books), "COLLECTED");
});

test("manual receivable and payable settlements cannot exceed outstanding", () => {
  const advance = dueCreateLines("RECEIVABLE", parseMoney("15000"));
  assert.equal(advance[0].debit, parseMoney("15000"));
  const part = dueSettleLines("RECEIVABLE", parseMoney("5000"), parseMoney("15000"));
  assert.equal(part.find((line) => line.key === "RECEIVABLE")?.credit, parseMoney("5000"));
  assert.throws(() => dueSettleLines("RECEIVABLE", parseMoney("10001"), parseMoney("10000")), /exceeds/);
  const received = dueCreateLines("PAYABLE", parseMoney("10000"));
  assert.equal(received.find((line) => line.key === "PAYABLE")?.credit, parseMoney("10000"));
  const repaid = dueSettleLines("PAYABLE", parseMoney("4000"), parseMoney("10000"));
  assert.equal(repaid.find((line) => line.key === "PAYABLE")?.debit, parseMoney("4000"));
});

test("transfers and openings are not income", () => {
  const transfer = transferLines(parseMoney("2500"));
  assert.equal(transfer.some((line) => line.key === "COMMISSION" || line.key === "EXPENSE"), false);
  const opening = openingLines(parseMoney("500"));
  assert.equal(opening.find((line) => line.key === "EQUITY")?.credit, parseMoney("500"));
});

test("Indian financial year is April to March", () => {
  assert.deepEqual(financialYear("2026-11-29"), {
    startYear: 2026,
    from: "2026-04-01",
    to: "2027-03-31",
  });
  assert.deepEqual(financialYear("2026-03-31"), {
    startYear: 2025,
    from: "2025-04-01",
    to: "2026-03-31",
  });
  const range = resolveRange("custom", "2026-04-01", "2026-04-01", new Date("2026-11-29T00:00:00Z"));
  assert.equal(range.from, "2026-04-01");
  assert.equal(range.to, "2026-04-01");
});
