import { commissionPaise } from "./money.ts";

export type Recognition = "ON_SERVICE" | "ON_COLLECTION";

export type Posting = { key: string; debit: bigint; credit: bigint };

export type TxnBooks = {
  principal: bigint;
  commission: bigint;
  collected: bigint;
  paidOut: bigint;
  held: bigint;
  receivable: bigint;
  commissionRecognized: bigint;
};

export function customerTotal(books: Pick<TxnBooks, "principal" | "commission">): bigint {
  return books.principal + books.commission;
}

export function assertBalanced(lines: Posting[]): Posting[] {
  if (lines.length === 0) throw new Error("Empty journal");
  let debit = 0n;
  let credit = 0n;
  for (const line of lines) {
    if (line.debit < 0n || line.credit < 0n) throw new Error("Negative amount");
    if (line.debit > 0n && line.credit > 0n) throw new Error("A line cannot be both a debit and a credit");
    if (line.debit === 0n && line.credit === 0n) throw new Error("Empty journal line");
    debit += line.debit;
    credit += line.credit;
  }
  if (debit !== credit) throw new Error(`Journal not balanced (${debit} vs ${credit})`);
  return lines;
}

function line(key: string, debit: bigint, credit: bigint): Posting {
  return { key, debit, credit };
}

function keep(lines: Posting[]): Posting[] {
  return assertBalanced(lines.filter((entry) => entry.debit > 0n || entry.credit > 0n));
}

export function priceTransaction(principal: bigint, rateScaled: bigint): { commission: bigint; total: bigint } {
  const commission = commissionPaise(principal, rateScaled);
  return { commission, total: principal + commission };
}

export function allocateCustomerFirstCollection(
  books: TxnBooks,
  amount: bigint,
): { toFunds: bigint; toCommission: bigint } {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  const due = customerTotal(books) - books.collected;
  if (amount > due) throw new Error("Collection exceeds the amount still due from the customer");
  const principalFunded = books.held + books.paidOut;
  const principalLeft = books.principal - principalFunded;
  if (principalLeft < 0n) throw new Error("Principal funding is inconsistent");
  const toFunds = amount < principalLeft ? amount : principalLeft;
  return { toFunds, toCommission: amount - toFunds };
}

export function customerFirstCollectionLines(books: TxnBooks, amount: bigint): Posting[] {
  const split = allocateCustomerFirstCollection(books, amount);
  return keep([
    line("ASSET", amount, 0n),
    line("FUNDS", 0n, split.toFunds),
    line("COMMISSION", 0n, split.toCommission),
  ]);
}

export function customerFirstPayoutLines(books: TxnBooks, amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  if (amount > books.held) throw new Error("Payout exceeds funds held for this transaction");
  if (books.paidOut + amount > books.principal) throw new Error("Payout exceeds principal");
  return keep([line("FUNDS", amount, 0n), line("ASSET", 0n, amount)]);
}

export function businessFirstPayoutSplit(
  books: TxnBooks,
  amount: bigint,
  recognition: Recognition,
): { receivableDebit: bigint; commissionCredit: bigint } {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  if (books.paidOut + amount > books.principal) throw new Error("Payout exceeds principal");
  const completesPrincipal = books.paidOut + amount === books.principal;
  const commissionCredit =
    recognition === "ON_SERVICE" && completesPrincipal ? books.commission - books.commissionRecognized : 0n;
  if (commissionCredit < 0n) throw new Error("Commission recognition is inconsistent");
  return { receivableDebit: amount + commissionCredit, commissionCredit };
}

export function businessFirstPayoutLines(books: TxnBooks, amount: bigint, recognition: Recognition): Posting[] {
  const split = businessFirstPayoutSplit(books, amount, recognition);
  return keep([
    line("RECEIVABLE", split.receivableDebit, 0n),
    line("ASSET", 0n, amount),
    line("COMMISSION", 0n, split.commissionCredit),
  ]);
}

export function businessFirstCollectionLines(books: TxnBooks, amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  const due = customerTotal(books) - books.collected;
  if (amount > due) throw new Error("Collection exceeds the amount still due from the customer");
  if (books.paidOut <= 0n && books.receivable <= 0n) {
    throw new Error("Record the payout before collecting on a business-first transaction");
  }
  const toReceivable = amount < books.receivable ? amount : books.receivable;
  const remainder = amount - toReceivable;
  const unrecognized = books.commission - books.commissionRecognized;
  if (remainder > unrecognized) {
    throw new Error("Collection exceeds the receivable and unrecognized commission");
  }
  return keep([
    line("ASSET", amount, 0n),
    line("RECEIVABLE", 0n, toReceivable),
    line("COMMISSION", 0n, remainder),
  ]);
}

export type DueKind = "RECEIVABLE" | "PAYABLE" | "CUSTOMER_DEPOSIT";

export function dueCreateLines(kind: DueKind, amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  if (kind === "RECEIVABLE") return keep([line("RECEIVABLE", amount, 0n), line("ASSET", 0n, amount)]);
  if (kind === "PAYABLE") return keep([line("ASSET", amount, 0n), line("PAYABLE", 0n, amount)]);
  return keep([line("ASSET", amount, 0n), line("DEPOSITS", 0n, amount)]);
}

export function dueSettleLines(kind: DueKind, amount: bigint, outstanding: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  if (amount > outstanding) throw new Error("Settlement exceeds the outstanding balance");
  if (kind === "RECEIVABLE") return keep([line("ASSET", amount, 0n), line("RECEIVABLE", 0n, amount)]);
  if (kind === "PAYABLE") return keep([line("PAYABLE", amount, 0n), line("ASSET", 0n, amount)]);
  return keep([line("DEPOSITS", amount, 0n), line("ASSET", 0n, amount)]);
}

export function transferLines(amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line("DEST", amount, 0n), line("SOURCE", 0n, amount)]);
}

export function expenseLines(amount: bigint, salary: boolean): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line(salary ? "SALARY" : "EXPENSE", amount, 0n), line("ASSET", 0n, amount)]);
}

/** Other income is not commission and not the customer's principal. */
export function otherIncomeLines(amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line("ASSET", amount, 0n), line("OTHER", 0n, amount)]);
}

/** Card usage raises a liability. It is not an expense. */
export function cardUsageLines(amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line("CARDCLR", amount, 0n), line("CARD", 0n, amount)]);
}

/** Paying the card bill settles the liability. It is not an expense. */
export function cardPaymentLines(amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line("CARD", amount, 0n), line("ASSET", 0n, amount)]);
}

export function openingLines(amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return keep([line("ASSET", amount, 0n), line("EQUITY", 0n, amount)]);
}

export function adjustmentLines(increase: boolean, amount: bigint): Posting[] {
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  return increase
    ? keep([line("ASSET", amount, 0n), line("EQUITY", 0n, amount)])
    : keep([line("EQUITY", amount, 0n), line("ASSET", 0n, amount)]);
}

export function nextStatus(books: TxnBooks, failed = false, reversed = false): string {
  if (reversed) return "REVERSED";
  if (failed) return "FAILED";
  const collectedDone = books.collected >= customerTotal(books);
  const paidDone = books.paidOut >= books.principal;
  if (books.collected === 0n && books.paidOut === 0n) return "PENDING";
  if (collectedDone && paidDone) return "COMPLETED";
  return "PARTIALLY_PAID";
}

export function nextCommissionStatus(books: TxnBooks, reversed = false): string {
  if (reversed) return "REVERSED";
  if (books.commission === 0n && books.collected >= books.principal && books.paidOut >= books.principal) return "COLLECTED";
  if (books.commissionRecognized <= 0n) return "EXPECTED";
  if (books.commissionRecognized < books.commission) return "PARTIAL";
  if (books.collected >= customerTotal(books)) return "COLLECTED";
  return "EARNED";
}

export function applyCustomerCollection(books: TxnBooks, amount: bigint): TxnBooks {
  const split = allocateCustomerFirstCollection(books, amount);
  return {
    ...books,
    collected: books.collected + amount,
    held: books.held + split.toFunds,
    commissionRecognized: books.commissionRecognized + split.toCommission,
  };
}

export function applyCustomerPayout(books: TxnBooks, amount: bigint): TxnBooks {
  customerFirstPayoutLines(books, amount);
  return { ...books, held: books.held - amount, paidOut: books.paidOut + amount };
}

export function applyBusinessPayout(books: TxnBooks, amount: bigint, recognition: Recognition): TxnBooks {
  const split = businessFirstPayoutSplit(books, amount, recognition);
  return {
    ...books,
    paidOut: books.paidOut + amount,
    receivable: books.receivable + split.receivableDebit,
    commissionRecognized: books.commissionRecognized + split.commissionCredit,
  };
}

export function applyBusinessCollection(books: TxnBooks, amount: bigint): TxnBooks {
  businessFirstCollectionLines(books, amount);
  const toReceivable = amount < books.receivable ? amount : books.receivable;
  const remainder = amount - toReceivable;
  return {
    ...books,
    collected: books.collected + amount,
    receivable: books.receivable - toReceivable,
    commissionRecognized: books.commissionRecognized + remainder,
  };
}
