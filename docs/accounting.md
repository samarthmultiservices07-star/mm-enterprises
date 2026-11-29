# Accounting rules

Business timezone: Asia/Kolkata. Money is integer paise with ROUND_HALF_UP. The database stores NUMERIC(18,2). JavaScript floating point is not used for postings.

Commission = principal × rate / 100, rounded half up to paise. Customer total = principal + commission. The rate on a transaction does not change when the default rate changes later.

## Customer first

Customer pays ₹10,100 on principal ₹10,000 at 1%.

- Dr collection account 10,100
- Cr customer funds payable 10,000
- Cr commission income 100

Payout of the principal:

- Dr customer funds payable 10,000
- Cr payout account 10,000

Partial collections fund principal before commission. A payout cannot exceed funds held for that transaction.

## Business first

Default recognition is when the principal payout is complete:

- Dr customer receivable 10,100
- Cr payout account 10,000
- Cr commission income 100

Collection:

- Dr collection account 10,100
- Cr customer receivable 10,100

The other policy recognizes commission only as cash is collected.

## Other movements

- Opening balances debit the asset and credit opening-balance equity.
- Fund transfers debit the destination and credit the source. They are not income or expense.
- Expenses debit the expense account and credit cash, bank, or UPI.
- A manual receivable debits receivables and credits the account the money left. A payable or customer deposit credits the liability and debits the account the money entered.
- Settlements cannot exceed the outstanding balance.
- Reversals swap the original lines. Posted journal rows cannot be updated or deleted.
- Available cash is the cash drawer plus active bank balances plus active UPI. Receivables, funds held, deposits, and expected commission are not available cash.

Every journal group must balance before it is saved, inside one database transaction. A submission key stops a double post.
