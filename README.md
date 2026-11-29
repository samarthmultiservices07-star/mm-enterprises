# MM Enterprises

Payment made simple. A ledger for a money-transfer desk: customer collections, beneficiary payouts, commission, cash, banks, UPI, dues, expenses, and day close.

The app records payments. It does not send them.

## Books

Sign in, create the business, then set opening balances. Each bank account has its own ledger account. Balances are sums of journal lines.

Employees join with an invite code sent by the owner. They see only their own transactions. Full reports, settings, and day close stay with the owner.

## Database

Preview uses a private Postgres database. Publishing connects Neon automatically. Do not add a `.env` file. The host injects `DATABASE_URL`. The connection form on the home page only tests a Neon string and does not store it.

Optional `DATA_KEY` encrypts bank account numbers. If it is unset, a preview key is used.

Business dates use Asia/Kolkata. The financial year is 1 April through 31 March.

## Checks

Money math and the worked examples (₹10,000 at 1%, receivables, payables, transfers) are covered by `src/lib/mm/money.test.ts` and `src/lib/mm/journals.test.ts`.
