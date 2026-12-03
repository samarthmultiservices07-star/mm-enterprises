alter table businesses add column if not exists gst text;
alter table businesses add column if not exists owner_name text;
alter table businesses add column if not exists default_credit_limit numeric(18,2) not null default 50000;
alter table businesses add column if not exists default_due_days integer not null default 30;

alter table customers add column if not exists kind text not null default 'REGULAR';
alter table customers drop constraint if exists customers_kind_chk;
alter table customers add constraint customers_kind_chk check (kind in ('REGULAR', 'BUSINESS', 'CREDIT'));
alter table customers add column if not exists credit_limit numeric(18,2) not null default 0;
alter table customers add column if not exists due_days integer not null default 30;

alter table money_dues add column if not exists party_kind text not null default 'INDIVIDUAL';
alter table money_dues drop constraint if exists dues_party_chk;
alter table money_dues add constraint dues_party_chk check (party_kind in ('INDIVIDUAL', 'BUSINESS'));
alter table money_dues add column if not exists contact_name text;
alter table money_dues add column if not exists collector_name text;

alter table txns drop constraint if exists txns_service_chk;
alter table txns add constraint txns_service_chk check (service_type in (
  'PAYMENT_TRANSFER', 'PAYMENT_WITHDRAWAL', 'CREDIT_CARD_CASH', 'AEPS_WITHDRAWAL', 'MONEY_RECEIVED'
));

create table if not exists service_settings (
  business_id text not null references businesses(id),
  service_type text not null,
  enabled boolean not null default true,
  calc text not null default 'PERCENT',
  rate numeric(8,4) not null default 1,
  fixed_amount numeric(18,2) not null default 0,
  primary key (business_id, service_type),
  constraint service_calc_chk check (calc in ('PERCENT', 'FIXED'))
);

insert into service_settings (business_id, service_type, enabled, calc, rate, fixed_amount)
select b.id, s.service_type, true, 'PERCENT', b.default_commission_rate, 0
from businesses b
cross join (values
  ('PAYMENT_TRANSFER'),
  ('PAYMENT_WITHDRAWAL'),
  ('CREDIT_CARD_CASH'),
  ('AEPS_WITHDRAWAL'),
  ('MONEY_RECEIVED')
) as s(service_type)
where not exists (
  select 1 from service_settings x where x.business_id = b.id and x.service_type = s.service_type
);

insert into ledger_accounts (id, business_id, code, name, category, subtype)
select b.id || '-1250', b.id, '1250', 'Card usage clearing', 'ASSET', 'CARDCLR'
from businesses b
where not exists (select 1 from ledger_accounts a where a.business_id = b.id and a.code = '1250');

insert into ledger_accounts (id, business_id, code, name, category, subtype)
select b.id || '-2300', b.id, '2300', 'Credit card payable', 'LIABILITY', 'CARD'
from businesses b
where not exists (select 1 from ledger_accounts a where a.business_id = b.id and a.code = '2300');

insert into ledger_accounts (id, business_id, code, name, category, subtype)
select b.id || '-4100', b.id, '4100', 'Other income', 'INCOME', 'OTHER'
from businesses b
where not exists (select 1 from ledger_accounts a where a.business_id = b.id and a.code = '4100');

create table if not exists credit_cards (
  id text primary key,
  business_id text not null references businesses(id),
  owner_name text not null,
  owner_mobile text,
  bank_name text not null,
  last4 text not null,
  credit_limit numeric(18,2) not null,
  billing_day integer not null,
  due_day integer not null,
  is_active boolean not null default true,
  created_by text not null,
  created_at timestamptz not null default now(),
  constraint card_days_chk check (billing_day between 1 and 28 and due_day between 1 and 28),
  constraint card_limit_chk check (credit_limit >= 0)
);

create table if not exists card_events (
  id text primary key,
  business_id text not null references businesses(id),
  card_id text not null references credit_cards(id),
  event_type text not null,
  amount numeric(18,2) not null,
  event_date date not null,
  narration text,
  journal_group_id text not null,
  recorded_by text not null,
  created_at timestamptz not null default now(),
  constraint card_event_chk check (event_type in ('USAGE', 'BILL_PAYMENT')),
  constraint card_event_amt_chk check (amount > 0)
);

create table if not exists other_income (
  id text primary key,
  business_id text not null references businesses(id),
  category text not null,
  amount numeric(18,2) not null,
  account_id text not null,
  payment_method text not null,
  income_date date not null,
  narration text,
  journal_group_id text not null,
  recorded_by text not null,
  reversed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint income_amt_chk check (amount > 0)
);
