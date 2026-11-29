create table if not exists businesses (
  id text primary key,
  name text not null,
  phone text,
  email text,
  address text,
  owner_user_id text not null,
  default_commission_rate numeric(8,4) not null default 1,
  commission_recognition text not null default 'ON_SERVICE',
  allow_overdraft boolean not null default false,
  currency text not null default 'INR',
  upi_name text,
  upi_vpa text,
  upi_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint businesses_recognition_chk check (commission_recognition in ('ON_SERVICE', 'ON_COLLECTION'))
);

create table if not exists memberships (
  id text primary key,
  business_id text not null references businesses(id),
  user_id text not null unique,
  role text not null,
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  constraint memberships_role_chk check (role in ('OWNER', 'EMPLOYEE')),
  constraint memberships_status_chk check (status in ('ACTIVE', 'INACTIVE'))
);

create table if not exists invitations (
  id text primary key,
  business_id text not null references businesses(id),
  email text not null,
  code text not null unique,
  status text not null default 'PENDING',
  created_by text not null,
  expires_at timestamptz not null,
  accepted_by text,
  created_at timestamptz not null default now(),
  constraint invitations_status_chk check (status in ('PENDING', 'ACCEPTED', 'REVOKED'))
);

create table if not exists ledger_accounts (
  id text primary key,
  business_id text not null references businesses(id),
  code text not null,
  name text not null,
  category text not null,
  subtype text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, code),
  constraint ledger_category_chk check (category in ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'))
);

create table if not exists bank_accounts (
  id text primary key,
  business_id text not null references businesses(id),
  ledger_account_id text not null references ledger_accounts(id),
  bank_name text not null,
  holder_name text not null,
  account_number_enc text not null,
  account_last4 text not null,
  ifsc text,
  branch text,
  nickname text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists customers (
  id text primary key,
  business_id text not null references businesses(id),
  name text not null,
  mobile text not null,
  email text,
  address text,
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, mobile)
);

create table if not exists txns (
  id text primary key,
  business_id text not null references businesses(id),
  customer_id text references customers(id),
  service_type text not null,
  workflow_type text not null,
  principal_amount numeric(18,2) not null,
  commission_rate numeric(8,4) not null,
  commission_amount numeric(18,2) not null,
  commission_payer text not null default 'CUSTOMER',
  customer_total numeric(18,2) not null,
  status text not null,
  commission_status text not null,
  transaction_date date not null,
  narration text,
  reference_number text,
  beneficiary_name text,
  beneficiary_mobile text,
  beneficiary_account_enc text,
  beneficiary_last4 text,
  beneficiary_ifsc text,
  beneficiary_upi text,
  collected_amount numeric(18,2) not null default 0,
  paid_out_amount numeric(18,2) not null default 0,
  held_amount numeric(18,2) not null default 0,
  receivable_amount numeric(18,2) not null default 0,
  commission_recognized numeric(18,2) not null default 0,
  idempotency_key text,
  created_by text not null,
  completed_at timestamptz,
  reversed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, idempotency_key),
  constraint txns_service_chk check (service_type in ('PAYMENT_TRANSFER', 'PAYMENT_WITHDRAWAL')),
  constraint txns_workflow_chk check (workflow_type in ('CUSTOMER_FIRST', 'BUSINESS_FIRST')),
  constraint txns_status_chk check (status in ('PENDING', 'PARTIALLY_PAID', 'COMPLETED', 'FAILED', 'REVERSED')),
  constraint txns_commission_status_chk check (commission_status in ('EXPECTED', 'EARNED', 'PARTIAL', 'COLLECTED', 'REVERSED')),
  constraint txns_amounts_chk check (
    principal_amount > 0
    and commission_amount >= 0
    and customer_total = principal_amount + commission_amount
    and collected_amount >= 0
    and paid_out_amount >= 0
  )
);

create table if not exists payments (
  id text primary key,
  business_id text not null references businesses(id),
  transaction_id text references txns(id),
  money_due_id text,
  expense_id text,
  fund_transfer_id text,
  account_id text not null references ledger_accounts(id),
  payment_type text not null,
  payment_method text not null,
  amount numeric(18,2) not null,
  commission_portion numeric(18,2) not null default 0,
  reference_number text,
  payment_status text not null,
  payment_date date not null,
  narration text,
  journal_group_id text not null,
  recorded_by text not null,
  created_at timestamptz not null default now(),
  constraint payments_amount_chk check (amount > 0),
  constraint payments_status_chk check (payment_status in ('POSTED', 'REVERSED'))
);

create table if not exists journal_entries (
  id text primary key,
  business_id text not null references businesses(id),
  journal_group_id text not null,
  account_id text not null references ledger_accounts(id),
  transaction_id text,
  payment_id text,
  debit_amount numeric(18,2) not null default 0,
  credit_amount numeric(18,2) not null default 0,
  posting_date date not null,
  source_type text not null,
  narration text,
  created_by text not null,
  created_at timestamptz not null default now(),
  constraint journal_nonneg_chk check (debit_amount >= 0 and credit_amount >= 0),
  constraint journal_one_side_chk check (not (debit_amount > 0 and credit_amount > 0)),
  constraint journal_nonzero_chk check (debit_amount > 0 or credit_amount > 0)
);

create table if not exists money_dues (
  id text primary key,
  business_id text not null references businesses(id),
  customer_id text references customers(id),
  person_name text not null,
  mobile text,
  due_type text not null,
  original_amount numeric(18,2) not null,
  outstanding_amount numeric(18,2) not null,
  due_date date,
  narration text,
  status text not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  constraint dues_type_chk check (due_type in ('RECEIVABLE', 'PAYABLE', 'CUSTOMER_DEPOSIT')),
  constraint dues_status_chk check (status in ('OPEN', 'PARTIAL', 'SETTLED', 'REVERSED')),
  constraint dues_amount_chk check (original_amount > 0 and outstanding_amount >= 0 and outstanding_amount <= original_amount)
);

create table if not exists money_due_settlements (
  id text primary key,
  business_id text not null references businesses(id),
  money_due_id text not null references money_dues(id),
  amount numeric(18,2) not null,
  account_id text not null,
  payment_method text not null,
  reference_number text,
  narration text,
  settlement_date date not null,
  journal_group_id text not null,
  recorded_by text not null,
  created_at timestamptz not null default now(),
  constraint settlement_amount_chk check (amount > 0)
);

create table if not exists expenses (
  id text primary key,
  business_id text not null references businesses(id),
  category text not null,
  amount numeric(18,2) not null,
  account_id text not null,
  payment_method text not null,
  expense_date date not null,
  narration text,
  receipt_note text,
  journal_group_id text not null,
  recorded_by text not null,
  reversed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint expense_amount_chk check (amount > 0)
);

create table if not exists fund_transfers (
  id text primary key,
  business_id text not null references businesses(id),
  source_account_id text not null,
  dest_account_id text not null,
  amount numeric(18,2) not null,
  transfer_date date not null,
  reference_number text,
  narration text,
  journal_group_id text not null,
  recorded_by text not null,
  created_at timestamptz not null default now(),
  constraint transfer_amount_chk check (amount > 0),
  constraint transfer_distinct_chk check (source_account_id <> dest_account_id)
);

create table if not exists daily_closings (
  id text primary key,
  business_id text not null references businesses(id),
  closing_date date not null,
  opening_cash numeric(18,2) not null,
  cash_in numeric(18,2) not null,
  cash_out numeric(18,2) not null,
  expected_cash numeric(18,2) not null,
  actual_cash numeric(18,2) not null,
  variance numeric(18,2) not null,
  bank_balances_json text not null,
  upi_balance numeric(18,2) not null,
  pending_count integer not null,
  commission_earned numeric(18,2) not null,
  commission_collected numeric(18,2) not null,
  expenses numeric(18,2) not null,
  notes text,
  closed_by text not null,
  created_at timestamptz not null default now(),
  unique (business_id, closing_date)
);

create table if not exists audit_logs (
  id text primary key,
  business_id text,
  actor_user_id text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata text,
  created_at timestamptz not null default now()
);

create table if not exists idempotency (
  business_id text not null references businesses(id),
  key text not null,
  entity_type text not null,
  entity_id text not null,
  created_at timestamptz not null default now(),
  primary key (business_id, key)
);

create index if not exists memberships_business_idx on memberships (business_id);
create index if not exists txns_business_date_idx on txns (business_id, transaction_date desc);
create index if not exists txns_created_by_idx on txns (business_id, created_by);
create index if not exists txns_customer_idx on txns (customer_id);
create index if not exists customers_business_name_idx on customers (business_id, name);
create index if not exists journal_account_date_idx on journal_entries (business_id, account_id, posting_date);
create index if not exists journal_group_idx on journal_entries (journal_group_id);
create index if not exists journal_txn_idx on journal_entries (transaction_id);
create index if not exists payments_txn_idx on payments (transaction_id);
create index if not exists payments_date_idx on payments (business_id, payment_date);
create index if not exists dues_business_idx on money_dues (business_id, status);
create index if not exists audit_business_idx on audit_logs (business_id, created_at desc);

create or replace function forbid_journal_mutation() returns trigger as $$
begin
  raise exception 'Journal entries are immutable';
end;
$$ language plpgsql;

drop trigger if exists journal_no_update on journal_entries;
create trigger journal_no_update
before update or delete on journal_entries
for each row execute function forbid_journal_mutation();

create or replace function assert_journal_balanced() returns trigger as $$
declare
  d numeric;
  c numeric;
begin
  select coalesce(sum(debit_amount), 0), coalesce(sum(credit_amount), 0)
    into d, c
  from journal_entries
  where journal_group_id = new.journal_group_id;
  if d <> c then
    raise exception 'Journal group % is not balanced (% vs %)', new.journal_group_id, d, c;
  end if;
  return null;
end;
$$ language plpgsql;

drop trigger if exists journal_balanced on journal_entries;
create constraint trigger journal_balanced
after insert on journal_entries
deferrable initially deferred
for each row
execute function assert_journal_balanced();
