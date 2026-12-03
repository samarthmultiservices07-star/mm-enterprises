import type { Sql } from "@/lib/db";
import { addDays, assertIsoDate, eachDate, resolveRange, type DatePreset } from "./dates";
import { BooksError } from "./errors";
import {
  adjustmentLines,
  allocateCustomerFirstCollection,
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
  expenseLines,
  cardPaymentLines,
  cardUsageLines,
  otherIncomeLines,
  nextCommissionStatus,
  nextStatus,
  openingLines,
  priceTransaction,
  transferLines,
  type DueKind,
  type Posting,
  type Recognition,
  type TxnBooks,
} from "./journals";
import { formatPaise, formatRate, normalizeMobile, parseMoney, parsePositiveMoney, parseRate } from "./money";
import { allModules, parseModules, serializeModules, type ModuleId } from "./modules";
import { isServiceType, SERVICE_TYPES, type ServiceType, INCOME_CATEGORIES } from "./services";
import { decryptSecret, encryptSecret, last4, maskLast4 } from "./secret";

export type Actor = {
  userId: string;
  businessId: string;
  role: "OWNER" | "EMPLOYEE";
  name: string;
  email: string;
  modules: ModuleId[];
};

type Biz = {
  id: string;
  allow_overdraft: boolean;
  commission_recognition: Recognition;
  default_commission_rate: string;
  upi_active: boolean;
};

const SYSTEM: [string, string, string, string][] = [
  ["1000", "Cash in drawer", "ASSET", "CASH"],
  ["1100", "UPI", "ASSET", "UPI"],
  ["1200", "Customer receivables", "ASSET", "RECEIVABLE"],
  ["1250", "Card usage clearing", "ASSET", "CARDCLR"],
  ["2000", "Customer funds payable", "LIABILITY", "FUNDS"],
  ["2100", "Business payables", "LIABILITY", "PAYABLE"],
  ["2200", "Customer deposits", "LIABILITY", "DEPOSITS"],
  ["2300", "Credit card payable", "LIABILITY", "CARD"],
  ["3000", "Opening balance equity", "EQUITY", "EQUITY"],
  ["4000", "Commission income", "INCOME", "COMMISSION"],
  ["4100", "Other income", "INCOME", "OTHER"],
  ["5000", "Operating expenses", "EXPENSE", "EXPENSE"],
  ["5100", "Employee salary", "EXPENSE", "SALARY"],
];

const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Internet",
  "Employee Salary",
  "Office Expenses",
  "Transportation",
  "Other Expenses",
] as const;

function nid(): string {
  return crypto.randomUUID();
}

function paise(value: unknown): bigint {
  if (value == null || value === "") return 0n;
  return parseMoney(String(value));
}

function stamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value == null ? "" : String(value);
}

function dateOf(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function clip(value: string | undefined | null, max: number, label: string): string {
  const text = (value ?? "").trim();
  if (text.length > max) throw new BooksError(`${label} is too long`);
  return text;
}

function idemKey(value: string): string {
  const key = value.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw new BooksError("Invalid submission key");
  return key;
}

async function rows<T>(sql: Sql, text: string, params: unknown[] = []): Promise<T[]> {
  return sql.query<T>(text, params);
}

async function first<T>(sql: Sql, text: string, params: unknown[] = []): Promise<T | null> {
  const found = await rows<T>(sql, text, params);
  return found[0] ?? null;
}

function assertOwner(actor: Actor) {
  if (actor.role !== "OWNER") throw new BooksError("Only the owner can do that.");
}

function assertModule(actor: Actor, moduleId: ModuleId) {
  if (actor.role === "OWNER") return;
  if (!actor.modules.includes(moduleId)) throw new BooksError("The owner has not opened that module for you.");
}

export async function loadActor(sql: Sql, userId: string): Promise<Actor | null> {
  const row = await first<{
    business_id: string;
    role: "OWNER" | "EMPLOYEE";
    status: string;
    modules: string;
    name: string;
    email: string;
  }>(
    sql,
    `select m.business_id, m.role, m.status, m.modules, u.name, u.email
     from memberships m
     join "user" u on u.id = m.user_id
     where m.user_id = $1`,
    [userId],
  );
  if (!row || row.status !== "ACTIVE") return null;
  return {
    userId,
    businessId: row.business_id,
    role: row.role,
    name: row.name,
    email: row.email,
    modules: row.role === "OWNER" ? allModules() : parseModules(row.modules),
  };
}

async function lockBusiness(sql: Sql, businessId: string): Promise<Biz> {
  const row = await first<Biz>(
    sql,
    `select id, allow_overdraft, commission_recognition, default_commission_rate::text, upi_active
     from businesses where id = $1 for update`,
    [businessId],
  );
  if (!row) throw new BooksError("Business not found");
  return row;
}

async function accountId(sql: Sql, businessId: string, code: string): Promise<string> {
  const row = await first<{ id: string }>(
    sql,
    `select id from ledger_accounts where business_id = $1 and code = $2`,
    [businessId, code],
  );
  if (!row) throw new BooksError("A ledger account is missing");
  return row.id;
}

async function systemIds(sql: Sql, businessId: string): Promise<Record<string, string>> {
  const list = await rows<{ id: string; code: string }>(
    sql,
    `select id, code from ledger_accounts where business_id = $1 and code in ('1000','1100','1200','1250','2000','2100','2200','2300','3000','4000','4100','5000','5100')`,
    [businessId],
  );
  const map: Record<string, string> = {};
  for (const row of list) map[row.code] = row.id;
  return {
    FUNDS: map["2000"],
    COMMISSION: map["4000"],
    RECEIVABLE: map["1200"],
    EQUITY: map["3000"],
    EXPENSE: map["5000"],
    SALARY: map["5100"],
    PAYABLE: map["2100"],
    DEPOSITS: map["2200"],
    CARD: map["2300"],
    CARDCLR: map["1250"],
    OTHER: map["4100"],
    CASH: map["1000"],
    UPI: map["1100"],
  };
}

async function assetBalance(sql: Sql, businessId: string, accountIdValue: string, asOf?: string): Promise<bigint> {
  const row = await first<{ bal: string }>(
    sql,
    `select coalesce(sum(debit_amount), 0) - coalesce(sum(credit_amount), 0) as bal
     from journal_entries
     where business_id = $1 and account_id = $2 ${asOf ? "and posting_date <= $3" : ""}`,
    asOf ? [businessId, accountIdValue, asOf] : [businessId, accountIdValue],
  );
  return paise(row?.bal);
}

async function assertSpendable(sql: Sql, biz: Biz, account: string, amount: bigint) {
  if (biz.allow_overdraft) return;
  const balance = await assetBalance(sql, biz.id, account);
  if (balance < amount) throw new BooksError("That account does not have enough available balance.");
}

async function replay(sql: Sql, businessId: string, key: string): Promise<string | null> {
  const row = await first<{ entity_id: string }>(
    sql,
    `select entity_id from idempotency where business_id = $1 and key = $2`,
    [businessId, key],
  );
  return row?.entity_id ?? null;
}

async function remember(sql: Sql, businessId: string, key: string, entityType: string, entityId: string) {
  await sql.query(
    `insert into idempotency (business_id, key, entity_type, entity_id) values ($1, $2, $3, $4)`,
    [businessId, key, entityType, entityId],
  );
}

async function audit(
  sql: Sql,
  actor: { userId: string; businessId?: string },
  action: string,
  entityType: string,
  entityId: string | null,
  metadata?: Record<string, string | number | boolean | null>,
) {
  await sql.query(
    `insert into audit_logs (id, business_id, actor_user_id, action, entity_type, entity_id, metadata)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [nid(), actor.businessId ?? null, actor.userId, action, entityType, entityId, metadata ? JSON.stringify(metadata) : null],
  );
}

async function postJournal(
  sql: Sql,
  opts: {
    businessId: string;
    transactionId?: string | null;
    paymentId?: string | null;
    date: string;
    sourceType: string;
    narration: string;
    createdBy: string;
    lines: { accountId: string; debit: bigint; credit: bigint }[];
  },
): Promise<string> {
  let debit = 0n;
  let credit = 0n;
  for (const line of opts.lines) {
    if (!line.accountId) throw new BooksError("A ledger account is missing");
    debit += line.debit;
    credit += line.credit;
  }
  if (debit !== credit || debit === 0n) throw new BooksError("The journal did not balance, so nothing was posted.");
  const groupId = nid();
  for (const line of opts.lines) {
    await sql.query(
      `insert into journal_entries (
        id, business_id, journal_group_id, account_id, transaction_id, payment_id,
        debit_amount, credit_amount, posting_date, source_type, narration, created_by
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        nid(),
        opts.businessId,
        groupId,
        line.accountId,
        opts.transactionId ?? null,
        opts.paymentId ?? null,
        formatPaise(line.debit),
        formatPaise(line.credit),
        opts.date,
        opts.sourceType,
        opts.narration,
        opts.createdBy,
      ],
    );
  }
  return groupId;
}

function mapPostings(postings: Posting[], ids: Record<string, string>) {
  return postings.map((entry) => {
    const account = ids[entry.key];
    if (!account) throw new BooksError("A ledger account is missing");
    return { accountId: account, debit: entry.debit, credit: entry.credit };
  });
}

async function resolveAsset(sql: Sql, businessId: string, method: string, bankAccountId?: string | null) {
  if (method === "CASH") return { accountId: await accountId(sql, businessId, "1000"), method: "CASH" };
  if (method === "UPI") {
    const biz = await first<{ upi_active: boolean }>(sql, `select upi_active from businesses where id = $1`, [businessId]);
    if (biz && biz.upi_active === false) throw new BooksError("UPI is inactive");
    return { accountId: await accountId(sql, businessId, "1100"), method: "UPI" };
  }
  if (method !== "BANK") throw new BooksError("Choose cash, bank, or UPI");
  if (!bankAccountId) throw new BooksError("Choose a bank account");
  const bank = await first<{ ledger_account_id: string; is_active: boolean; business_id: string }>(
    sql,
    `select ledger_account_id, is_active, business_id from bank_accounts where id = $1`,
    [bankAccountId],
  );
  if (!bank || bank.business_id !== businessId) throw new BooksError("Bank account not found");
  if (!bank.is_active) throw new BooksError("That bank account is inactive");
  return { accountId: bank.ledger_account_id, method: "BANK" };
}

type TxnRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  service_type: string;
  workflow_type: "CUSTOMER_FIRST" | "BUSINESS_FIRST";
  principal_amount: string;
  commission_rate: string;
  commission_amount: string;
  commission_payer: string;
  customer_total: string;
  status: string;
  commission_status: string;
  transaction_date: string;
  narration: string | null;
  reference_number: string | null;
  beneficiary_name: string | null;
  beneficiary_mobile: string | null;
  beneficiary_last4: string | null;
  beneficiary_ifsc: string | null;
  beneficiary_upi: string | null;
  collected_amount: string;
  paid_out_amount: string;
  held_amount: string;
  receivable_amount: string;
  commission_recognized: string;
  created_by: string;
  completed_at: string | null;
  reversed_at: string | null;
  created_at: string;
};

function booksOf(row: TxnRow): TxnBooks {
  return {
    principal: paise(row.principal_amount),
    commission: paise(row.commission_amount),
    collected: paise(row.collected_amount),
    paidOut: paise(row.paid_out_amount),
    held: paise(row.held_amount),
    receivable: paise(row.receivable_amount),
    commissionRecognized: paise(row.commission_recognized),
  };
}

async function loadTxn(sql: Sql, actor: Actor, txnId: string, lock: boolean): Promise<TxnRow> {
  const row = await first<TxnRow>(
    sql,
    `select * from txns where id = $1 and business_id = $2 ${lock ? "for update" : ""}`,
    [txnId, actor.businessId],
  );
  if (!row) throw new BooksError("Transaction not found");
  if (actor.role === "EMPLOYEE" && row.created_by !== actor.userId) {
    throw new BooksError("You can only open your own transactions");
  }
  return { ...row, transaction_date: dateOf(row.transaction_date) };
}

async function saveBooks(sql: Sql, txnId: string, businessId: string, books: TxnBooks) {
  const status = nextStatus(books);
  const commissionStatus = nextCommissionStatus(books);
  await sql.query(
    `update txns set
      collected_amount = $1, paid_out_amount = $2, held_amount = $3, receivable_amount = $4,
      commission_recognized = $5, status = $6, commission_status = $7,
      completed_at = case when $6 = 'COMPLETED' then coalesce(completed_at, now()) else completed_at end
     where id = $8 and business_id = $9`,
    [
      formatPaise(books.collected),
      formatPaise(books.paidOut),
      formatPaise(books.held),
      formatPaise(books.receivable),
      formatPaise(books.commissionRecognized),
      status,
      commissionStatus,
      txnId,
      businessId,
    ],
  );
}

async function insertPayment(
  sql: Sql,
  opts: {
    businessId: string;
    transactionId?: string | null;
    moneyDueId?: string | null;
    expenseId?: string | null;
    fundTransferId?: string | null;
    accountId: string;
    paymentType: string;
    method: string;
    amount: bigint;
    commissionPortion?: bigint;
    reference?: string;
    date: string;
    narration: string;
    groupId: string;
    userId: string;
    paymentId?: string;
  },
) {
  const paymentId = opts.paymentId ?? nid();
  await sql.query(
    `insert into payments (
      id, business_id, transaction_id, money_due_id, expense_id, fund_transfer_id,
      account_id, payment_type, payment_method, amount, commission_portion, reference_number,
      payment_status, payment_date, narration, journal_group_id, recorded_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'POSTED',$13,$14,$15,$16)`,
    [
      paymentId,
      opts.businessId,
      opts.transactionId ?? null,
      opts.moneyDueId ?? null,
      opts.expenseId ?? null,
      opts.fundTransferId ?? null,
      opts.accountId,
      opts.paymentType,
      opts.method,
      formatPaise(opts.amount),
      formatPaise(opts.commissionPortion ?? 0n),
      opts.reference || null,
      opts.date,
      opts.narration,
      opts.groupId,
      opts.userId,
    ],
  );
  return paymentId;
}

export async function getPublicProfile(sql: Sql) {
  const row = await first<{ name: string; phone: string | null; email: string | null; address: string | null }>(
    sql,
    `select name, phone, email, address from businesses order by created_at asc limit 1`,
  );
  return row ?? { name: "MM Enterprises", phone: null, email: null, address: null };
}

export async function createBusiness(
  sql: Sql,
  userId: string,
  input: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    openingCash?: string;
    upiName?: string;
    upiVpa?: string;
    openingUpi?: string;
    commissionRate?: string;
    idempotencyKey: string;
  },
) {
  const key = idemKey(input.idempotencyKey);
  const existingMember = await first<{ business_id: string }>(sql, `select business_id from memberships where user_id = $1`, [userId]);
  if (existingMember) throw new BooksError("You already belong to a business.");
  const replayed = await first<{ entity_id: string }>(
    sql,
    `select entity_id from idempotency where key = $1 and business_id in (select id from businesses where owner_user_id = $2)`,
    [key, userId],
  );
  if (replayed) return { id: replayed.entity_id, replayed: true };

  const name = clip(input.name, 120, "Business name");
  if (name.length < 2) throw new BooksError("Enter the business name");
  const rate = parseRate(input.commissionRate?.trim() ? input.commissionRate : "1");
  const businessId = nid();
  await sql.query(
    `insert into businesses (
      id, name, phone, email, address, owner_user_id, default_commission_rate, upi_name, upi_vpa
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      businessId,
      name,
      clip(input.phone, 80, "Phone") || null,
      clip(input.email, 160, "Email") || null,
      clip(input.address, 300, "Address") || null,
      userId,
      formatRate(rate),
      clip(input.upiName, 80, "UPI name") || null,
      clip(input.upiVpa, 80, "UPI ID") || null,
    ],
  );
  await sql.query(
    `insert into memberships (id, business_id, user_id, role) values ($1,$2,$3,'OWNER')`,
    [nid(), businessId, userId],
  );
  const ids: Record<string, string> = {};
  for (const [code, accountName, category, subtype] of SYSTEM) {
    const account = nid();
    ids[code] = account;
    await sql.query(
      `insert into ledger_accounts (id, business_id, code, name, category, subtype) values ($1,$2,$3,$4,$5,$6)`,
      [account, businessId, code, accountName, category, subtype],
    );
  }
  for (const service of SERVICE_TYPES) {
    await sql.query(
      `insert into service_settings (business_id, service_type, enabled, calc, rate, fixed_amount) values ($1,$2,true,'PERCENT',$3,0)`,
      [businessId, service.id, formatRate(rate)],
    );
  }
  const actor = { userId, businessId };
  const today = assertIsoDate(input.openingCash || input.openingUpi ? undefinedDate() : undefinedDate());
  const cash = input.openingCash?.trim() ? parsePositiveMoney(input.openingCash) : 0n;
  if (cash > 0n) {
    const groupId = await postJournal(sql, {
      businessId,
      date: today,
      sourceType: "OPENING",
      narration: "Opening cash in drawer",
      createdBy: userId,
      lines: mapPostings(openingLines(cash), { ASSET: ids["1000"], EQUITY: ids["3000"] }),
    });
    await insertPayment(sql, {
      businessId,
      accountId: ids["1000"],
      paymentType: "OPENING",
      method: "CASH",
      amount: cash,
      date: today,
      narration: "Opening cash in drawer",
      groupId,
      userId,
    });
  }
  const upi = input.openingUpi?.trim() ? parsePositiveMoney(input.openingUpi) : 0n;
  if (upi > 0n) {
    const groupId = await postJournal(sql, {
      businessId,
      date: today,
      sourceType: "OPENING",
      narration: "Opening UPI balance",
      createdBy: userId,
      lines: mapPostings(openingLines(upi), { ASSET: ids["1100"], EQUITY: ids["3000"] }),
    });
    await insertPayment(sql, {
      businessId,
      accountId: ids["1100"],
      paymentType: "OPENING",
      method: "UPI",
      amount: upi,
      date: today,
      narration: "Opening UPI balance",
      groupId,
      userId,
    });
  }
  await remember(sql, businessId, key, "business", businessId);
  await audit(sql, actor, "business.create", "business", businessId, { name });
  return { id: businessId, replayed: false };
}

function undefinedDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export async function sessionView(sql: Sql, userId: string) {
  const user = await first<{ name: string; email: string }>(sql, `select name, email from "user" where id = $1`, [userId]);
  const actor = await loadActor(sql, userId);
  if (!actor || !user) {
    return { userId, name: user?.name ?? "", email: user?.email ?? "", business: null };
  }
  const biz = await first<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    default_commission_rate: string;
    commission_recognition: string;
    allow_overdraft: boolean;
    upi_name: string | null;
    upi_vpa: string | null;
    upi_active: boolean;
    gst: string | null;
    owner_name: string | null;
    default_credit_limit: string;
    default_due_days: number;
  }>(
    sql,
    `select id, name, phone, email, address, default_commission_rate::text, commission_recognition,
            allow_overdraft, upi_name, upi_vpa, upi_active, gst, owner_name,
            default_credit_limit::text, default_due_days
     from businesses where id = $1`,
    [actor.businessId],
  );
  return {
    userId,
    name: user.name,
    email: user.email,
    business: biz
      ? {
          id: biz.id,
          name: biz.name,
          phone: biz.phone,
          email: biz.email,
          address: biz.address,
          role: actor.role,
          modules: actor.modules,
          commissionRate: String(biz.default_commission_rate),
          recognition: biz.commission_recognition,
          allowOverdraft: biz.allow_overdraft,
          upiName: biz.upi_name,
          upiVpa: biz.upi_vpa,
          upiActive: biz.upi_active,
          gst: biz.gst,
          ownerName: biz.owner_name,
          defaultCreditLimit: String(biz.default_credit_limit),
          defaultDueDays: Number(biz.default_due_days),
        }
      : null,
  };
}

export async function updateSettings(
  sql: Sql,
  actor: Actor,
  input: {
    name?: string;
    phone?: string;
    email?: string;
    address?: string;
    commissionRate?: string;
    recognition?: string;
    allowOverdraft?: boolean;
    upiName?: string;
    upiVpa?: string;
    upiActive?: boolean;
    gst?: string;
    ownerName?: string;
    defaultCreditLimit?: string;
    defaultDueDays?: string;
  },
) {
  assertOwner(actor);
  await lockBusiness(sql, actor.businessId);
  const rate = input.commissionRate != null ? parseRate(input.commissionRate) : null;
  if (input.recognition && input.recognition !== "ON_SERVICE" && input.recognition !== "ON_COLLECTION") {
    throw new BooksError("Choose a commission recognition policy");
  }
  const creditLimit = input.defaultCreditLimit?.trim() ? parseMoney(input.defaultCreditLimit) : null;
  if (creditLimit != null && creditLimit < 0n) throw new BooksError("Credit limit cannot be negative");
  const dueDays = input.defaultDueDays?.trim() ? Number(input.defaultDueDays) : null;
  if (dueDays != null && (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 365)) throw new BooksError("Due period must be between 1 and 365 days");
  await sql.query(
    `update businesses set
      name = coalesce($2, name),
      phone = $3,
      email = $4,
      address = $5,
      default_commission_rate = coalesce($6, default_commission_rate),
      commission_recognition = coalesce($7, commission_recognition),
      allow_overdraft = coalesce($8, allow_overdraft),
      upi_name = $9,
      upi_vpa = $10,
      upi_active = coalesce($11, upi_active),
      gst = $12,
      owner_name = $13,
      default_credit_limit = coalesce($14, default_credit_limit),
      default_due_days = coalesce($15, default_due_days),
      updated_at = now()
     where id = $1`,
    [
      actor.businessId,
      input.name ? clip(input.name, 120, "Name") : null,
      clip(input.phone, 80, "Phone") || null,
      clip(input.email, 160, "Email") || null,
      clip(input.address, 300, "Address") || null,
      rate != null ? formatRate(rate) : null,
      input.recognition ?? null,
      input.allowOverdraft ?? null,
      clip(input.upiName, 80, "UPI name") || null,
      clip(input.upiVpa, 80, "UPI ID") || null,
      input.upiActive ?? null,
      clip(input.gst, 20, "GST") || null,
      clip(input.ownerName, 120, "Owner") || null,
      creditLimit != null ? formatPaise(creditLimit) : null,
      dueDays,
    ],
  );
  if (rate != null) {
    await sql.query(
      `insert into audit_logs (id, business_id, actor_user_id, action, entity_type, entity_id, metadata)
       values ($1,$2,$3,'commission.rule','business',$2,$4)`,
      [nid(), actor.businessId, actor.userId, JSON.stringify({ rate: formatRate(rate) })],
    );
  }
  await audit(sql, actor, "settings.update", "business", actor.businessId);
  return { ok: true };
}

export async function createBank(
  sql: Sql,
  actor: Actor,
  input: {
    bankName: string;
    holderName: string;
    accountNumber: string;
    ifsc?: string;
    branch?: string;
    nickname: string;
    openingBalance?: string;
    idempotencyKey: string;
  },
) {
  assertModule(actor, "accounts");
  const key = idemKey(input.idempotencyKey);
  await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const number = input.accountNumber.replace(/\s/g, "");
  if (!/^\d{6,18}$/.test(number)) throw new BooksError("Enter a valid account number");
  const bankId = nid();
  const ledgerId = nid();
  const nickname = clip(input.nickname, 60, "Nickname");
  if (nickname.length < 2) throw new BooksError("Enter a nickname");
  await sql.query(
    `insert into ledger_accounts (id, business_id, code, name, category, subtype)
     values ($1,$2,$3,$4,'ASSET','BANK')`,
    [ledgerId, actor.businessId, `13-${bankId.slice(0, 8)}`, `Bank · ${nickname}`],
  );
  await sql.query(
    `insert into bank_accounts (
      id, business_id, ledger_account_id, bank_name, holder_name, account_number_enc, account_last4, ifsc, branch, nickname
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      bankId,
      actor.businessId,
      ledgerId,
      clip(input.bankName, 80, "Bank name"),
      clip(input.holderName, 80, "Account holder"),
      encryptSecret(number),
      last4(number),
      clip(input.ifsc, 20, "IFSC").toUpperCase() || null,
      clip(input.branch, 80, "Branch") || null,
      nickname,
    ],
  );
  const opening = input.openingBalance?.trim() ? parsePositiveMoney(input.openingBalance) : 0n;
  if (opening > 0n) {
    const equity = await accountId(sql, actor.businessId, "3000");
    const groupId = await postJournal(sql, {
      businessId: actor.businessId,
      date: undefinedDate(),
      sourceType: "OPENING",
      narration: `Opening balance · ${nickname}`,
      createdBy: actor.userId,
      lines: mapPostings(openingLines(opening), { ASSET: ledgerId, EQUITY: equity }),
    });
    await insertPayment(sql, {
      businessId: actor.businessId,
      accountId: ledgerId,
      paymentType: "OPENING",
      method: "BANK",
      amount: opening,
      date: undefinedDate(),
      narration: `Opening balance · ${nickname}`,
      groupId,
      userId: actor.userId,
    });
  }
  await remember(sql, actor.businessId, key, "bank", bankId);
  await audit(sql, actor, "bank.create", "bank", bankId, { nickname, last4: last4(number) });
  return { id: bankId, replayed: false };
}

export async function updateBank(
  sql: Sql,
  actor: Actor,
  bankId: string,
  input: { bankName?: string; holderName?: string; ifsc?: string; branch?: string; nickname?: string; isActive?: boolean },
) {
  assertModule(actor, "accounts");
  await lockBusiness(sql, actor.businessId);
  const bank = await first<{ ledger_account_id: string; is_active: boolean }>(
    sql,
    `select ledger_account_id, is_active from bank_accounts where id = $1 and business_id = $2`,
    [bankId, actor.businessId],
  );
  if (!bank) throw new BooksError("Bank account not found");
  if (input.isActive === false) {
    const balance = await assetBalance(sql, actor.businessId, bank.ledger_account_id);
    if (balance !== 0n) throw new BooksError("Transfer the balance out before deactivating this account");
  }
  await sql.query(
    `update bank_accounts set
      bank_name = coalesce($3, bank_name),
      holder_name = coalesce($4, holder_name),
      ifsc = $5,
      branch = $6,
      nickname = coalesce($7, nickname),
      is_active = coalesce($8, is_active)
     where id = $1 and business_id = $2`,
    [
      bankId,
      actor.businessId,
      input.bankName ? clip(input.bankName, 80, "Bank name") : null,
      input.holderName ? clip(input.holderName, 80, "Holder") : null,
      input.ifsc != null ? clip(input.ifsc, 20, "IFSC").toUpperCase() || null : null,
      input.branch != null ? clip(input.branch, 80, "Branch") || null : null,
      input.nickname ? clip(input.nickname, 60, "Nickname") : null,
      input.isActive ?? null,
    ],
  );
  if (input.isActive != null) {
    await sql.query(`update ledger_accounts set is_active = $2 where id = $1`, [bank.ledger_account_id, input.isActive]);
  }
  await audit(sql, actor, "bank.update", "bank", bankId, { active: input.isActive ?? null });
  return { ok: true };
}

export async function revealBank(sql: Sql, actor: Actor, bankId: string) {
  assertOwner(actor);
  const bank = await first<{ account_number_enc: string }>(
    sql,
    `select account_number_enc from bank_accounts where id = $1 and business_id = $2`,
    [bankId, actor.businessId],
  );
  if (!bank) throw new BooksError("Bank account not found");
  await audit(sql, actor, "bank.reveal", "bank", bankId);
  return { accountNumber: decryptSecret(bank.account_number_enc) };
}

export async function listSources(sql: Sql, actor: Actor) {
  if (actor.role !== "OWNER" && actor.modules.length === 0) {
    throw new BooksError("The owner has not opened that module for you.");
  }
  const cashId = await accountId(sql, actor.businessId, "1000");
  const upiId = await accountId(sql, actor.businessId, "1100");
  const asOf = undefinedDate();
  const banks = await rows<{
    id: string;
    nickname: string;
    bank_name: string;
    account_last4: string;
    ifsc: string | null;
    branch: string | null;
    holder_name: string;
    is_active: boolean;
    ledger_account_id: string;
  }>(
    sql,
    `select id, nickname, bank_name, account_last4, ifsc, branch, holder_name, is_active, ledger_account_id
     from bank_accounts where business_id = $1 order by created_at asc`,
    [actor.businessId],
  );
  const cash = formatPaise(await assetBalance(sql, actor.businessId, cashId, asOf));
  const upi = formatPaise(await assetBalance(sql, actor.businessId, upiId, asOf));
  const bankRows = [];
  for (const bank of banks) {
    bankRows.push({
      id: bank.id,
      nickname: bank.nickname,
      bankName: bank.bank_name,
      holderName: bank.holder_name,
      masked: maskLast4(bank.account_last4),
      ifsc: bank.ifsc,
      branch: bank.branch,
      active: bank.is_active,
      balance: formatPaise(await assetBalance(sql, actor.businessId, bank.ledger_account_id, asOf)),
      activity: (await rows<{ posting_date: string; narration: string | null; debit_amount: string; credit_amount: string }>(
        sql,
        `select posting_date, narration, debit_amount::text, credit_amount::text
         from journal_entries where business_id = $1 and account_id = $2
         order by posting_date desc, created_at desc limit 6`,
        [actor.businessId, bank.ledger_account_id],
      )).map((line) => {
        const added = paise(line.debit_amount) > 0n;
        return {
          date: dateOf(line.posting_date),
          narration: line.narration || (added ? "Added to this bank" : "Deducted from this bank"),
          added,
          amount: formatPaise(added ? paise(line.debit_amount) : paise(line.credit_amount)),
        };
      }),
    });
  }
  return { cash, upi, banks: bankRows, asOf };
}

export async function postOpening(
  sql: Sql,
  actor: Actor,
  input: { target: "CASH" | "UPI"; amount: string; date: string; narration?: string; idempotencyKey: string },
) {
  assertModule(actor, "accounts");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const code = input.target === "CASH" ? "1000" : "1100";
  const ledger = await accountId(sql, actor.businessId, code);
  const existing = await first<{ id: string }>(
    sql,
    `select id from journal_entries where business_id = $1 and account_id = $2 limit 1`,
    [actor.businessId, ledger],
  );
  if (existing) throw new BooksError("This account already has postings. Record an adjustment instead.");
  const amount = parsePositiveMoney(input.amount);
  const date = assertIsoDate(input.date);
  const equity = await accountId(sql, biz.id, "3000");
  const narration = clip(input.narration, 240, "Narration") || `Opening ${input.target === "CASH" ? "cash" : "UPI"} balance`;
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "OPENING",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(openingLines(amount), { ASSET: ledger, EQUITY: equity }),
  });
  await insertPayment(sql, {
    businessId: actor.businessId,
    accountId: ledger,
    paymentType: "OPENING",
    method: input.target,
    amount,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await remember(sql, actor.businessId, key, "opening", groupId);
  await audit(sql, actor, "opening.post", "journal", groupId, { target: input.target, amount: formatPaise(amount) });
  return { id: groupId, replayed: false };
}

export async function postAdjustment(
  sql: Sql,
  actor: Actor,
  input: {
    target: "CASH" | "UPI" | "BANK";
    bankAccountId?: string;
    increase: boolean;
    amount: string;
    date: string;
    narration: string;
    idempotencyKey: string;
  },
) {
  assertModule(actor, "accounts");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const asset = await resolveAsset(
    sql,
    actor.businessId,
    input.target === "BANK" ? "BANK" : input.target,
    input.bankAccountId,
  );
  const amount = parsePositiveMoney(input.amount);
  if (!input.increase) await assertSpendable(sql, biz, asset.accountId, amount);
  const equity = await accountId(sql, actor.businessId, "3000");
  const narration = clip(input.narration, 240, "Narration");
  if (narration.length < 3) throw new BooksError("Describe the adjustment");
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date: assertIsoDate(input.date),
    sourceType: "ADJUSTMENT",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(adjustmentLines(input.increase, amount), { ASSET: asset.accountId, EQUITY: equity }),
  });
  await remember(sql, actor.businessId, key, "adjustment", groupId);
  await audit(sql, actor, "balance.adjust", "journal", groupId, { increase: input.increase, amount: formatPaise(amount) });
  return { id: groupId, replayed: false };
}

export async function transferFunds(
  sql: Sql,
  actor: Actor,
  input: {
    sourceMethod: string;
    sourceBankId?: string;
    destMethod: string;
    destBankId?: string;
    amount: string;
    date: string;
    reference?: string;
    narration?: string;
    idempotencyKey: string;
  },
) {
  assertModule(actor, "accounts");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const source = await resolveAsset(sql, actor.businessId, input.sourceMethod, input.sourceBankId);
  const dest = await resolveAsset(sql, actor.businessId, input.destMethod, input.destBankId);
  if (source.accountId === dest.accountId) throw new BooksError("Choose two different accounts");
  const amount = parsePositiveMoney(input.amount);
  await assertSpendable(sql, biz, source.accountId, amount);
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 240, "Narration") || "Fund transfer";
  const transferId = nid();
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "TRANSFER",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(transferLines(amount), { DEST: dest.accountId, SOURCE: source.accountId }),
  });
  await sql.query(
    `insert into fund_transfers (
      id, business_id, source_account_id, dest_account_id, amount, transfer_date, reference_number, narration, journal_group_id, recorded_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [transferId, actor.businessId, source.accountId, dest.accountId, formatPaise(amount), date, clip(input.reference, 80, "Reference") || null, narration, groupId, actor.userId],
  );
  await insertPayment(sql, {
    businessId: actor.businessId,
    fundTransferId: transferId,
    accountId: source.accountId,
    paymentType: "TRANSFER_OUT",
    method: source.method,
    amount,
    date,
    narration,
    groupId,
    userId: actor.userId,
    reference: input.reference,
  });
  await remember(sql, actor.businessId, key, "transfer", transferId);
  await audit(sql, actor, "transfer.create", "fund_transfer", transferId, { amount: formatPaise(amount) });
  return { id: transferId, replayed: false };
}

async function findOrCreateCustomer(
  sql: Sql,
  actor: Actor,
  input: { name: string; mobile: string; email?: string; address?: string },
) {
  const mobile = normalizeMobile(input.mobile);
  const name = clip(input.name, 120, "Customer name");
  if (name.length < 2) throw new BooksError("Enter the customer name");
  const existing = await first<{ id: string }>(
    sql,
    `select id from customers where business_id = $1 and mobile = $2`,
    [actor.businessId, mobile],
  );
  if (existing) {
    await sql.query(
      `update customers set name = $3, email = coalesce($4, email), address = coalesce($5, address), updated_at = now()
       where id = $1 and business_id = $2`,
      [existing.id, actor.businessId, name, clip(input.email, 160, "Email") || null, clip(input.address, 300, "Address") || null],
    );
    return existing.id;
  }
  const customerId = nid();
  await sql.query(
    `insert into customers (id, business_id, name, mobile, email, address, created_by)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [customerId, actor.businessId, name, mobile, clip(input.email, 160, "Email") || null, clip(input.address, 300, "Address") || null, actor.userId],
  );
  await audit(sql, actor, "customer.create", "customer", customerId);
  return customerId;
}

export async function saveCustomer(
  sql: Sql,
  actor: Actor,
  input: { id?: string; name: string; mobile: string; email?: string; address?: string; notes?: string; kind?: string; creditLimit?: string; dueDays?: string },
) {
  assertModule(actor, "customers");
  const mobile = normalizeMobile(input.mobile);
  const name = clip(input.name, 120, "Name");
  if (name.length < 2) throw new BooksError("Enter the customer name");
  const kind = input.kind === "BUSINESS" || input.kind === "CREDIT" ? input.kind : "REGULAR";
  const biz = await first<{ default_credit_limit: string; default_due_days: number }>(
    sql,
    `select default_credit_limit::text, default_due_days from businesses where id = $1`,
    [actor.businessId],
  );
  const limit = input.creditLimit?.trim()
    ? parseMoney(input.creditLimit)
    : kind === "CREDIT"
      ? paise(biz?.default_credit_limit ?? "50000")
      : 0n;
  if (limit < 0n) throw new BooksError("Credit limit cannot be negative");
  const dueDays = input.dueDays?.trim() ? Number(input.dueDays) : Number(biz?.default_due_days ?? 30);
  if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 365) throw new BooksError("Due period must be between 1 and 365 days");
  if (input.id) {
    const owned = await first<{ id: string }>(sql, `select id from customers where id = $1 and business_id = $2`, [input.id, actor.businessId]);
    if (!owned) throw new BooksError("Customer not found");
    await sql.query(
      `update customers set name=$3, mobile=$4, email=$5, address=$6, notes=$7, kind=$8, credit_limit=$9, due_days=$10, updated_at=now()
       where id=$1 and business_id=$2`,
      [input.id, actor.businessId, name, mobile, clip(input.email, 160, "Email") || null, clip(input.address, 300, "Address") || null, clip(input.notes, 500, "Notes") || null, kind, formatPaise(limit), dueDays],
    );
    await audit(sql, actor, "customer.update", "customer", input.id, { kind });
    return { id: input.id };
  }
  const customerId = nid();
  await sql.query(
    `insert into customers (id, business_id, name, mobile, email, address, notes, created_by, kind, credit_limit, due_days)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [customerId, actor.businessId, name, mobile, clip(input.email, 160, "Email") || null, clip(input.address, 300, "Address") || null, clip(input.notes, 500, "Notes") || null, actor.userId, kind, formatPaise(limit), dueDays],
  );
  await audit(sql, actor, "customer.create", "customer", customerId, { kind });
  return { id: customerId };
}

export async function listCustomers(sql: Sql, actor: Actor, search?: string, view?: string) {
  assertModule(actor, "customers");
  const params: unknown[] = [actor.businessId];
  let where = "c.business_id = $1";
  if (search?.trim()) {
    params.push(`%${search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    where += ` and (c.name ilike $${params.length} escape '\\' or c.mobile ilike $${params.length} escape '\\')`;
  }
  if (view === "regular" || view === "business" || view === "credit") {
    params.push(view.toUpperCase());
    where += ` and c.kind = $${params.length}`;
  }
  const list = await rows<{
    id: string;
    name: string;
    mobile: string;
    email: string | null;
    kind: string;
    credit_limit: string;
    due_days: number;
    outstanding: string;
    txns: number;
    volume: string;
  }>(
    sql,
    `select c.id, c.name, c.mobile, c.email, c.kind, c.credit_limit::text, c.due_days,
        coalesce(sum(case when d.due_type = 'RECEIVABLE' and d.status in ('OPEN','PARTIAL') then d.outstanding_amount else 0 end),0)::text as outstanding,
        count(distinct t.id) filter (where t.status not in ('FAILED','REVERSED'))::int as txns,
        coalesce(sum(case when t.status not in ('FAILED','REVERSED') then t.principal_amount else 0 end),0)::text as volume
     from customers c
     left join money_dues d on d.customer_id = c.id and d.business_id = c.business_id
     left join txns t on t.customer_id = c.id and t.business_id = c.business_id
     where ${where}
     group by c.id
     order by c.name asc
     limit 300`,
    params,
  );
  const rowsOut = list.map((row) => {
    const outstanding = paise(row.outstanding);
    const limit = paise(row.credit_limit);
    return {
      id: row.id,
      name: row.name,
      mobile: row.mobile,
      email: row.email,
      kind: row.kind,
      creditLimit: formatPaise(limit),
      creditAvailable: formatPaise(limit > outstanding ? limit - outstanding : 0n),
      dueDays: Number(row.due_days),
      outstanding: formatPaise(outstanding),
      txns: Number(row.txns ?? 0),
      volume: formatPaise(paise(row.volume)),
    };
  });
  return view === "outstanding" ? rowsOut.filter((row) => paise(row.outstanding) > 0n) : rowsOut;
}

export async function customerProfile(sql: Sql, actor: Actor, customerId: string) {
  assertModule(actor, "customers");
  const customer = await first<{
    id: string;
    name: string;
    mobile: string;
    email: string | null;
    address: string | null;
    notes: string | null;
    created_at: string;
  }>(sql, `select id, name, mobile, email, address, notes, created_at from customers where id = $1 and business_id = $2`, [customerId, actor.businessId]);
  if (!customer) throw new BooksError("Customer not found");
  const params: unknown[] = [actor.businessId, customerId];
  let scope = "";
  if (actor.role === "EMPLOYEE") {
    params.push(actor.userId);
    scope = ` and created_by = $3`;
  }
  const txns = await rows<TxnRow>(
    sql,
    `select * from txns where business_id = $1 and customer_id = $2 ${scope} order by transaction_date desc, created_at desc limit 50`,
    params,
  );
  const dues = await rows<{ due_type: string; outstanding: string }>(
    sql,
    `select due_type, coalesce(sum(outstanding_amount),0) as outstanding
     from money_dues where business_id = $1 and customer_id = $2 and status in ('OPEN','PARTIAL')
     group by due_type`,
    [actor.businessId, customerId],
  );
  return {
    customer: { ...customer, created_at: stamp(customer.created_at) },
    transactions: txns.map(presentTxn),
    dues: dues.map((row) => ({ type: row.due_type, outstanding: String(row.outstanding) })),
  };
}

function presentTxn(row: TxnRow) {
  return {
    id: row.id,
    serviceType: row.service_type,
    workflowType: row.workflow_type,
    principal: String(row.principal_amount),
    commissionRate: String(row.commission_rate),
    commission: String(row.commission_amount),
    customerTotal: String(row.customer_total),
    status: row.status,
    commissionStatus: row.commission_status,
    date: dateOf(row.transaction_date),
    narration: row.narration,
    reference: row.reference_number,
    beneficiaryName: row.beneficiary_name,
    beneficiaryMobile: row.beneficiary_mobile,
    beneficiaryMasked: maskLast4(row.beneficiary_last4),
    beneficiaryIfsc: row.beneficiary_ifsc,
    beneficiaryUpi: row.beneficiary_upi,
    collected: String(row.collected_amount),
    paidOut: String(row.paid_out_amount),
    held: String(row.held_amount),
    receivable: String(row.receivable_amount),
    commissionRecognized: String(row.commission_recognized),
    createdBy: row.created_by,
    createdAt: stamp(row.created_at),
    customerId: row.customer_id,
  };
}

type Leg = { method: string; bankAccountId?: string; amount: string; date: string; reference?: string };

async function applyLeg(
  sql: Sql,
  actor: Actor,
  biz: Biz,
  txn: TxnRow,
  kind: "COLLECTION" | "PAYOUT",
  leg: Leg,
) {
  if (txn.status === "REVERSED" || txn.status === "FAILED") throw new BooksError("This transaction is closed");
  const books = booksOf(txn);
  const amount = parsePositiveMoney(leg.amount);
  const asset = await resolveAsset(sql, actor.businessId, leg.method, leg.bankAccountId);
  const sys = await systemIds(sql, actor.businessId);
  const ids: Record<string, string> = { ...sys, ASSET: asset.accountId };
  const date = assertIsoDate(leg.date);
  let lines: Posting[];
  let next: TxnBooks;
  let portion = 0n;
  if (kind === "COLLECTION") {
    if (txn.workflow_type === "CUSTOMER_FIRST") {
      portion = allocateCustomerFirstCollection(books, amount).toCommission;
      lines = customerFirstCollectionLines(books, amount);
      next = applyCustomerCollection(books, amount);
    } else {
      const toReceivable = amount < books.receivable ? amount : books.receivable;
      portion = amount - toReceivable;
      lines = businessFirstCollectionLines(books, amount);
      next = applyBusinessCollection(books, amount);
    }
  } else {
    await assertSpendable(sql, biz, asset.accountId, amount);
    if (txn.workflow_type === "CUSTOMER_FIRST") {
      lines = customerFirstPayoutLines(books, amount);
      next = applyCustomerPayout(books, amount);
    } else {
      lines = businessFirstPayoutLines(books, amount, biz.commission_recognition);
      next = applyBusinessPayout(books, amount, biz.commission_recognition);
    }
  }
  const paymentId = nid();
  const narration = kind === "COLLECTION" ? "Customer collection" : txn.service_type === "PAYMENT_WITHDRAWAL" ? "Withdrawal payout" : "Beneficiary payout";
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    transactionId: txn.id,
    paymentId,
    date,
    sourceType: kind === "COLLECTION" ? "COLLECTION" : "PAYOUT",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(lines, ids),
  });
  await insertPayment(sql, {
    paymentId,
    businessId: actor.businessId,
    transactionId: txn.id,
    accountId: asset.accountId,
    paymentType: kind === "COLLECTION" ? "CUSTOMER_COLLECTION" : "BENEFICIARY_PAYOUT",
    method: asset.method,
    amount,
    commissionPortion: portion,
    reference: clip(leg.reference, 80, "Reference") || undefined,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await saveBooks(sql, txn.id, actor.businessId, next);
  Object.assign(txn, {
    collected_amount: formatPaise(next.collected),
    paid_out_amount: formatPaise(next.paidOut),
    held_amount: formatPaise(next.held),
    receivable_amount: formatPaise(next.receivable),
    commission_recognized: formatPaise(next.commissionRecognized),
    status: nextStatus(next),
    commission_status: nextCommissionStatus(next),
  });
}

export async function createTransaction(
  sql: Sql,
  actor: Actor,
  input: {
    serviceType: ServiceType;
    workflowType: "CUSTOMER_FIRST" | "BUSINESS_FIRST";
    customerName: string;
    customerMobile: string;
    customerEmail?: string;
    beneficiaryName?: string;
    beneficiaryMobile?: string;
    beneficiaryAccount?: string;
    beneficiaryIfsc?: string;
    beneficiaryUpi?: string;
    principal: string;
    commissionRate?: string;
    date: string;
    narration?: string;
    reference?: string;
    collection?: Leg | null;
    payout?: Leg | null;
    idempotencyKey: string;
  },
) {
  assertModule(actor, "transactions");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const principal = parsePositiveMoney(input.principal);
  if (!isServiceType(input.serviceType)) throw new BooksError("Choose a service");
  const setting = await first<{ enabled: boolean; calc: string; rate: string; fixed_amount: string }>(
    sql,
    `select enabled, calc, rate::text, fixed_amount::text from service_settings where business_id = $1 and service_type = $2`,
    [actor.businessId, input.serviceType],
  );
  if (setting && setting.enabled === false) throw new BooksError("This service is turned off. Old entries stay on the ledger.");
  let rate: bigint;
  let commission: bigint;
  if (input.commissionRate?.trim()) {
    rate = parseRate(input.commissionRate);
    commission = priceTransaction(principal, rate).commission;
  } else if (setting?.calc === "FIXED") {
    rate = 0n;
    commission = paise(setting.fixed_amount);
    if (commission < 0n) throw new BooksError("Fixed commission cannot be negative");
  } else {
    rate = parseRate(setting?.rate ?? String(biz.default_commission_rate));
    commission = priceTransaction(principal, rate).commission;
  }
  const total = principal + commission;
  const customerId = await findOrCreateCustomer(sql, actor, {
    name: input.customerName,
    mobile: input.customerMobile,
    email: input.customerEmail,
  });
  const txnId = nid();
  const account = input.beneficiaryAccount?.replace(/\s/g, "") ?? "";
  if (account && !/^\d{6,18}$/.test(account)) throw new BooksError("Beneficiary account number looks invalid");
  const beneficiaryName = clip(input.beneficiaryName, 120, "Beneficiary") || clip(input.customerName, 120, "Customer");
  await sql.query(
    `insert into txns (
      id, business_id, customer_id, service_type, workflow_type, principal_amount, commission_rate,
      commission_amount, commission_payer, customer_total, status, commission_status, transaction_date,
      narration, reference_number, beneficiary_name, beneficiary_mobile, beneficiary_account_enc, beneficiary_last4,
      beneficiary_ifsc, beneficiary_upi, idempotency_key, created_by
    ) values (
      $1,$2,$3,$4,$5,$6,$7,$8,'CUSTOMER',$9,'PENDING','EXPECTED',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20
    )`,
    [
      txnId,
      actor.businessId,
      customerId,
      input.serviceType,
      input.workflowType,
      formatPaise(principal),
      formatRate(rate),
      formatPaise(commission),
      formatPaise(total),
      assertIsoDate(input.date),
      clip(input.narration, 400, "Narration") || null,
      clip(input.reference, 80, "Reference") || null,
      beneficiaryName,
      input.beneficiaryMobile ? normalizeMobile(input.beneficiaryMobile) : null,
      account ? encryptSecret(account) : null,
      account ? last4(account) : null,
      clip(input.beneficiaryIfsc, 20, "IFSC").toUpperCase() || null,
      clip(input.beneficiaryUpi, 80, "UPI") || null,
      key,
      actor.userId,
    ],
  );
  await remember(sql, actor.businessId, key, "transaction", txnId);
  const txn = await loadTxn(sql, actor, txnId, true);
  if (input.workflowType === "BUSINESS_FIRST" && input.collection && !input.payout) {
    throw new BooksError("Record the payout before collection on a business-first transaction");
  }
  if (input.workflowType === "CUSTOMER_FIRST") {
    if (input.collection) await applyLeg(sql, actor, biz, txn, "COLLECTION", input.collection);
    if (input.payout) await applyLeg(sql, actor, biz, txn, "PAYOUT", input.payout);
  } else {
    if (input.payout) await applyLeg(sql, actor, biz, txn, "PAYOUT", input.payout);
    if (input.collection) await applyLeg(sql, actor, biz, txn, "COLLECTION", input.collection);
  }
  await audit(sql, actor, "transaction.create", "transaction", txnId, {
    service: input.serviceType,
    principal: formatPaise(principal),
    commission: formatPaise(commission),
  });
  return { id: txnId, replayed: false, commission: formatPaise(commission), total: formatPaise(total) };
}

export async function postCollection(sql: Sql, actor: Actor, txnId: string, leg: Leg & { idempotencyKey: string }) {
  assertModule(actor, "transactions");
  const key = idemKey(leg.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const txn = await loadTxn(sql, actor, txnId, true);
  await applyLeg(sql, actor, biz, txn, "COLLECTION", leg);
  await remember(sql, actor.businessId, key, "collection", txnId);
  await audit(sql, actor, "transaction.collect", "transaction", txnId, { amount: leg.amount });
  return { id: txnId, replayed: false };
}

export async function postPayout(sql: Sql, actor: Actor, txnId: string, leg: Leg & { idempotencyKey: string }) {
  assertModule(actor, "transactions");
  const key = idemKey(leg.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const txn = await loadTxn(sql, actor, txnId, true);
  await applyLeg(sql, actor, biz, txn, "PAYOUT", leg);
  await remember(sql, actor.businessId, key, "payout", txnId);
  await audit(sql, actor, "transaction.payout", "transaction", txnId, { amount: leg.amount });
  return { id: txnId, replayed: false };
}

export async function failTransaction(sql: Sql, actor: Actor, txnId: string) {
  assertModule(actor, "transactions");
  await lockBusiness(sql, actor.businessId);
  const txn = await loadTxn(sql, actor, txnId, true);
  const books = booksOf(txn);
  if (books.collected !== 0n || books.paidOut !== 0n) {
    throw new BooksError("Reverse the transaction instead of marking it failed");
  }
  await sql.query(
    `update txns set status = 'FAILED' where id = $1 and business_id = $2`,
    [txnId, actor.businessId],
  );
  await audit(sql, actor, "transaction.fail", "transaction", txnId);
  return { ok: true };
}

export async function reverseTransaction(sql: Sql, actor: Actor, txnId: string, idempotencyKey: string) {
  assertOwner(actor);
  const key = idemKey(idempotencyKey);
  await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const txn = await loadTxn(sql, actor, txnId, true);
  if (txn.status === "REVERSED") throw new BooksError("Already reversed");
  if (txn.status === "FAILED") throw new BooksError("Failed transactions have no ledger postings");
  const lines = await rows<{
    account_id: string;
    debit_amount: string;
    credit_amount: string;
    source_type: string;
    narration: string | null;
    posting_date: string;
  }>(
    sql,
    `select account_id, debit_amount::text, credit_amount::text, source_type, narration, posting_date
     from journal_entries where transaction_id = $1 and business_id = $2 order by created_at asc`,
    [txnId, actor.businessId],
  );
  if (lines.length === 0) {
    await sql.query(`update txns set status = 'REVERSED', commission_status = 'REVERSED', reversed_at = now() where id = $1`, [txnId]);
  } else {
    const groupId = nid();
    let debit = 0n;
    let credit = 0n;
    for (const line of lines) {
      const nextDebit = paise(line.credit_amount);
      const nextCredit = paise(line.debit_amount);
      debit += nextDebit;
      credit += nextCredit;
      await sql.query(
        `insert into journal_entries (
          id, business_id, journal_group_id, account_id, transaction_id, debit_amount, credit_amount,
          posting_date, source_type, narration, created_by
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          nid(),
          actor.businessId,
          groupId,
          line.account_id,
          txnId,
          formatPaise(nextDebit),
          formatPaise(nextCredit),
          dateOf(line.posting_date),
          line.source_type,
          `Reversal: ${line.narration ?? "transaction"}`,
          actor.userId,
        ],
      );
    }
    if (debit !== credit) throw new BooksError("The reversal journal did not balance, so nothing was posted.");
    await sql.query(
      `update payments set payment_status = 'REVERSED' where transaction_id = $1 and business_id = $2`,
      [txnId, actor.businessId],
    );
    await sql.query(
      `update txns set status = 'REVERSED', commission_status = 'REVERSED', reversed_at = now(),
        held_amount = 0, receivable_amount = 0 where id = $1 and business_id = $2`,
      [txnId, actor.businessId],
    );
  }
  await remember(sql, actor.businessId, key, "reversal", txnId);
  await audit(sql, actor, "transaction.reverse", "transaction", txnId);
  return { id: txnId, replayed: false };
}

export async function listTransactions(
  sql: Sql,
  actor: Actor,
  filter: {
    from?: string;
    to?: string;
    customerId?: string;
    employeeId?: string;
    serviceType?: string;
    status?: string;
    method?: string;
    bankAccountId?: string;
    q?: string;
    limit?: number;
    offset?: number;
  },
) {
  assertModule(actor, "transactions");
  const params: unknown[] = [actor.businessId];
  let where = "t.business_id = $1";
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (actor.role === "EMPLOYEE") where += ` and t.created_by = ${add(actor.userId)}`;
  else if (filter.employeeId) where += ` and t.created_by = ${add(filter.employeeId)}`;
  if (filter.from) where += ` and t.transaction_date >= ${add(assertIsoDate(filter.from))}`;
  if (filter.to) where += ` and t.transaction_date <= ${add(assertIsoDate(filter.to))}`;
  if (filter.customerId) where += ` and t.customer_id = ${add(filter.customerId)}`;
  if (filter.serviceType) where += ` and t.service_type = ${add(filter.serviceType)}`;
  if (filter.status) where += ` and t.status = ${add(filter.status)}`;
  if (filter.method) {
    where += ` and exists (select 1 from payments p where p.transaction_id = t.id and p.payment_method = ${add(filter.method)})`;
  }
  if (filter.bankAccountId) {
    const bank = await first<{ ledger_account_id: string }>(
      sql,
      `select ledger_account_id from bank_accounts where id = $1 and business_id = $2`,
      [filter.bankAccountId, actor.businessId],
    );
    if (bank) where += ` and exists (select 1 from payments p where p.transaction_id = t.id and p.account_id = ${add(bank.ledger_account_id)})`;
  }
  if (filter.q?.trim()) {
    const token = `%${filter.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
    const p = add(token);
    where += ` and (t.beneficiary_name ilike ${p} escape '\\' or coalesce(t.reference_number,'') ilike ${p} escape '\\' or coalesce(t.narration,'') ilike ${p} escape '\\' or c.name ilike ${p} escape '\\' or c.mobile ilike ${p} escape '\\')`;
  }
  const limit = Math.min(Math.max(filter.limit ?? 25, 1), 100);
  const offset = Math.max(filter.offset ?? 0, 0);
  const totalRow = await first<{ count: number }>(
    sql,
    `select count(*)::int as count from txns t left join customers c on c.id = t.customer_id where ${where}`,
    params,
  );
  const list = await rows<TxnRow & { customer_name: string | null; customer_mobile: string | null; added_to: string | null; sent_from: string | null }>(
    sql,
    `select t.*, c.name as customer_name, c.mobile as customer_mobile, added.added_to, sent.sent_from
     from txns t
     left join customers c on c.id = t.customer_id
     left join lateral (
       select 'Into ' || case
         when p.payment_method = 'CASH' then 'cash'
         when p.payment_method = 'UPI' then 'UPI'
         else coalesce(b.bank_name || ' · ' || b.nickname, a.name)
       end as added_to
       from payments p
       join ledger_accounts a on a.id = p.account_id
       left join bank_accounts b on b.ledger_account_id = p.account_id and b.business_id = p.business_id
       where p.transaction_id = t.id and p.business_id = t.business_id and p.payment_status = 'POSTED' and p.payment_type = 'CUSTOMER_COLLECTION'
       order by p.created_at desc limit 1
     ) added on true
     left join lateral (
       select 'From ' || case
         when p.payment_method = 'CASH' then 'cash'
         when p.payment_method = 'UPI' then 'UPI'
         else coalesce(b.bank_name || ' · ' || b.nickname, a.name)
       end as sent_from
       from payments p
       join ledger_accounts a on a.id = p.account_id
       left join bank_accounts b on b.ledger_account_id = p.account_id and b.business_id = p.business_id
       where p.transaction_id = t.id and p.business_id = t.business_id and p.payment_status = 'POSTED' and p.payment_type = 'BENEFICIARY_PAYOUT'
       order by p.created_at desc limit 1
     ) sent on true
     where ${where}
     order by t.transaction_date desc, t.created_at desc
     limit ${limit} offset ${offset}`,
    params,
  );
  return {
    total: Number(totalRow?.count ?? 0),
    rows: list.map((row) => ({ ...presentTxn(row), customerName: row.customer_name, customerMobile: row.customer_mobile, addedTo: row.added_to, sentFrom: row.sent_from })),
  };
}

export async function transactionDetail(sql: Sql, actor: Actor, txnId: string) {
  assertModule(actor, "transactions");
  const txn = await loadTxn(sql, actor, txnId, false);
  const customer = txn.customer_id
    ? await first<{ name: string; mobile: string }>(sql, `select name, mobile from customers where id = $1 and business_id = $2`, [txn.customer_id, actor.businessId])
    : null;
  const payments = await rows<{
    id: string;
    payment_type: string;
    payment_method: string;
    amount: string;
    commission_portion: string;
    reference_number: string | null;
    payment_status: string;
    payment_date: string;
    narration: string | null;
    account_name: string;
  }>(
    sql,
    `select p.id, p.payment_type, p.payment_method, p.amount::text, p.commission_portion::text, p.reference_number,
            p.payment_status, p.payment_date, p.narration, a.name as account_name
     from payments p join ledger_accounts a on a.id = p.account_id
     where p.transaction_id = $1 and p.business_id = $2
     order by p.created_at asc`,
    [txnId, actor.businessId],
  );
  const journal = await rows<{
    debit_amount: string;
    credit_amount: string;
    posting_date: string;
    narration: string | null;
    account_name: string;
    source_type: string;
  }>(
    sql,
    `select j.debit_amount::text, j.credit_amount::text, j.posting_date, j.narration, a.name as account_name, j.source_type
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.transaction_id = $1 and j.business_id = $2
     order by j.created_at asc`,
    [txnId, actor.businessId],
  );
  return {
    transaction: { ...presentTxn(txn), customerName: customer?.name ?? null, customerMobile: customer?.mobile ?? null },
    payments: payments.map((row) => ({ ...row, payment_date: dateOf(row.payment_date), amount: String(row.amount), commission_portion: String(row.commission_portion) })),
    journal: journal.map((row) => ({
      account: row.account_name,
      debit: String(row.debit_amount),
      credit: String(row.credit_amount),
      date: dateOf(row.posting_date),
      narration: row.narration,
      source: row.source_type,
    })),
  };
}

export async function createDue(
  sql: Sql,
  actor: Actor,
  input: {
    kind: DueKind;
    personName: string;
    mobile?: string;
    amount: string;
    method: string;
    bankAccountId?: string;
    dueDate?: string;
    date?: string;
    narration?: string;
    partyKind?: string;
    contact?: string;
    collector?: string;
    override?: boolean;
    idempotencyKey: string;
  },
) {
  assertModule(actor, "dues");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  if (actor.role === "EMPLOYEE" && input.kind !== "RECEIVABLE") {
    throw new BooksError("Employees can record receivables only");
  }
  const amount = parsePositiveMoney(input.amount);
  const asset = await resolveAsset(sql, actor.businessId, input.method, input.bankAccountId);
  if (input.kind === "RECEIVABLE" || input.kind === "PAYABLE") {
    if (input.kind === "RECEIVABLE") await assertSpendable(sql, biz, asset.accountId, amount);
  }
  if (input.kind === "CUSTOMER_DEPOSIT") {
    /* money in */
  }
  if (input.kind === "PAYABLE") {
    /* money in that we owe */
  }
  const sys = await systemIds(sql, actor.businessId);
  const ids = { ...sys, ASSET: asset.accountId };
  const dueId = nid();
  const date = input.date ? assertIsoDate(input.date) : undefinedDate();
  const narration = clip(input.narration, 300, "Narration") || input.kind;
  let customerId: string | null = null;
  if (input.mobile?.trim()) {
    customerId = await findOrCreateCustomer(sql, actor, { name: input.personName, mobile: input.mobile });
    if (input.kind === "RECEIVABLE") {
      const customer = await first<{ kind: string; credit_limit: string }>(
        sql,
        `select kind, credit_limit::text from customers where id = $1 and business_id = $2`,
        [customerId, actor.businessId],
      );
      if (customer?.kind === "CREDIT") {
        const open = paise((await first<{ bal: string }>(
          sql,
          `select coalesce(sum(outstanding_amount),0)::text as bal from money_dues
           where business_id = $1 and customer_id = $2 and due_type = 'RECEIVABLE' and status in ('OPEN','PARTIAL')`,
          [actor.businessId, customerId],
        ))?.bal);
        const limit = paise(customer.credit_limit);
        if (open + amount > limit && !(input.override && actor.role === "OWNER")) {
          throw new BooksError("This is above the customer's credit limit. Only the owner can override it.");
        }
      }
    }
  }
  const lines = dueCreateLines(input.kind, amount);
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "DUE",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(lines, ids),
  });
  await sql.query(
    `insert into money_dues (
      id, business_id, customer_id, person_name, mobile, due_type, original_amount, outstanding_amount, due_date, narration, status, created_by,
      party_kind, contact_name, collector_name
    ) values ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,'OPEN',$10,$11,$12,$13)`,
    [
      dueId,
      actor.businessId,
      customerId,
      clip(input.personName, 120, "Name"),
      input.mobile ? normalizeMobile(input.mobile) : null,
      input.kind,
      formatPaise(amount),
      input.dueDate ? assertIsoDate(input.dueDate) : null,
      narration,
      actor.userId,
      input.partyKind === "BUSINESS" ? "BUSINESS" : "INDIVIDUAL",
      clip(input.contact, 120, "Contact") || null,
      clip(input.collector, 120, "Collector") || null,
    ],
  );
  await insertPayment(sql, {
    businessId: actor.businessId,
    moneyDueId: dueId,
    accountId: asset.accountId,
    paymentType: input.kind === "RECEIVABLE" ? "DUE_ADVANCE" : "DUE_RECEIPT",
    method: asset.method,
    amount,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await remember(sql, actor.businessId, key, "due", dueId);
  await audit(sql, actor, "due.create", "money_due", dueId, { kind: input.kind, amount: formatPaise(amount) });
  return { id: dueId, replayed: false };
}

export async function settleDue(
  sql: Sql,
  actor: Actor,
  dueId: string,
  input: { amount: string; method: string; bankAccountId?: string; date: string; reference?: string; narration?: string; idempotencyKey: string },
) {
  assertModule(actor, "dues");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const due = await first<{
    id: string;
    due_type: DueKind;
    outstanding_amount: string;
    original_amount: string;
    status: string;
    created_by: string;
  }>(sql, `select id, due_type, outstanding_amount::text, original_amount::text, status, created_by from money_dues where id = $1 and business_id = $2 for update`, [dueId, actor.businessId]);
  if (!due) throw new BooksError("Record not found");
  if (actor.role === "EMPLOYEE" && due.created_by !== actor.userId) throw new BooksError("You can only settle your own records");
  if (due.status === "SETTLED" || due.status === "REVERSED") throw new BooksError("This balance is already closed");
  const outstanding = paise(due.outstanding_amount);
  const amount = parsePositiveMoney(input.amount);
  const asset = await resolveAsset(sql, actor.businessId, input.method, input.bankAccountId);
  if (due.due_type !== "RECEIVABLE") await assertSpendable(sql, biz, asset.accountId, amount);
  const sys = await systemIds(sql, actor.businessId);
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 240, "Narration") || "Settlement";
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "SETTLEMENT",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(dueSettleLines(due.due_type, amount, outstanding), { ...sys, ASSET: asset.accountId }),
  });
  const left = outstanding - amount;
  await sql.query(
    `update money_dues set outstanding_amount = $3, status = $4 where id = $1 and business_id = $2`,
    [dueId, actor.businessId, formatPaise(left), left === 0n ? "SETTLED" : "PARTIAL"],
  );
  const settlementId = nid();
  await sql.query(
    `insert into money_due_settlements (
      id, business_id, money_due_id, amount, account_id, payment_method, reference_number, narration, settlement_date, journal_group_id, recorded_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [settlementId, actor.businessId, dueId, formatPaise(amount), asset.accountId, asset.method, clip(input.reference, 80, "Reference") || null, narration, date, groupId, actor.userId],
  );
  await insertPayment(sql, {
    businessId: actor.businessId,
    moneyDueId: dueId,
    accountId: asset.accountId,
    paymentType: "DUE_SETTLEMENT",
    method: asset.method,
    amount,
    reference: input.reference,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await remember(sql, actor.businessId, key, "settlement", settlementId);
  await audit(sql, actor, "due.settle", "money_due", dueId, { amount: formatPaise(amount) });
  return { id: settlementId, outstanding: formatPaise(left), replayed: false };
}

export async function listDues(sql: Sql, actor: Actor, kind?: string) {
  assertModule(actor, "dues");
  const params: unknown[] = [actor.businessId];
  let where = "business_id = $1";
  if (actor.role === "EMPLOYEE") {
    params.push(actor.userId);
    where += ` and created_by = $${params.length}`;
  }
  if (kind) {
    params.push(kind);
    where += ` and due_type = $${params.length}`;
  }
  const list = await rows<{
    id: string;
    person_name: string;
    mobile: string | null;
    due_type: string;
    original_amount: string;
    outstanding_amount: string;
    due_date: string | null;
    narration: string | null;
    status: string;
    party_kind: string;
    contact_name: string | null;
    collector_name: string | null;
    created_at: string;
  }>(sql, `select id, person_name, mobile, due_type, original_amount::text, outstanding_amount::text, due_date, narration, status, party_kind, contact_name, collector_name, created_at from money_dues where ${where} order by created_at desc limit 200`, params);
  return list.map((row) => ({
    id: row.id,
    personName: row.person_name,
    mobile: row.mobile,
    kind: row.due_type,
    original: String(row.original_amount),
    outstanding: String(row.outstanding_amount),
    dueDate: row.due_date ? dateOf(row.due_date) : null,
    narration: row.narration,
    status: row.status,
    partyKind: row.party_kind,
    contact: row.contact_name,
    collector: row.collector_name,
    createdAt: stamp(row.created_at),
  }));
}

export async function dueHistory(sql: Sql, actor: Actor, dueId: string) {
  assertModule(actor, "dues");
  const due = await first<{ id: string; created_by: string }>(sql, `select id, created_by from money_dues where id = $1 and business_id = $2`, [dueId, actor.businessId]);
  if (!due) throw new BooksError("Record not found");
  if (actor.role === "EMPLOYEE" && due.created_by !== actor.userId) throw new BooksError("You can only open your own records");
  const history = await rows<{
    id: string;
    amount: string;
    payment_method: string;
    reference_number: string | null;
    narration: string | null;
    settlement_date: string;
  }>(
    sql,
    `select id, amount::text, payment_method, reference_number, narration, settlement_date
     from money_due_settlements where money_due_id = $1 and business_id = $2 order by created_at asc`,
    [dueId, actor.businessId],
  );
  return history.map((row) => ({ ...row, amount: String(row.amount), settlement_date: dateOf(row.settlement_date) }));
}

export async function createExpense(
  sql: Sql,
  actor: Actor,
  input: { category: string; amount: string; method: string; bankAccountId?: string; date: string; narration?: string; receiptNote?: string; idempotencyKey: string },
) {
  assertModule(actor, "expenses");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  if (!EXPENSE_CATEGORIES.includes(input.category as (typeof EXPENSE_CATEGORIES)[number])) throw new BooksError("Choose an expense category");
  const amount = parsePositiveMoney(input.amount);
  const asset = await resolveAsset(sql, actor.businessId, input.method, input.bankAccountId);
  await assertSpendable(sql, biz, asset.accountId, amount);
  const sys = await systemIds(sql, actor.businessId);
  const salary = input.category === "Employee Salary";
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 300, "Narration") || input.category;
  const expenseId = nid();
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "EXPENSE",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(expenseLines(amount, salary), { ...sys, ASSET: asset.accountId }),
  });
  await sql.query(
    `insert into expenses (
      id, business_id, category, amount, account_id, payment_method, expense_date, narration, receipt_note, journal_group_id, recorded_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [expenseId, actor.businessId, input.category, formatPaise(amount), asset.accountId, asset.method, date, narration, clip(input.receiptNote, 200, "Receipt") || null, groupId, actor.userId],
  );
  await insertPayment(sql, {
    businessId: actor.businessId,
    expenseId,
    accountId: asset.accountId,
    paymentType: "EXPENSE",
    method: asset.method,
    amount,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await remember(sql, actor.businessId, key, "expense", expenseId);
  await audit(sql, actor, "expense.create", "expense", expenseId, { category: input.category, amount: formatPaise(amount) });
  return { id: expenseId, replayed: false };
}

export async function listExpenses(sql: Sql, actor: Actor, from?: string, to?: string) {
  assertModule(actor, "expenses");
  const params: unknown[] = [actor.businessId];
  let where = "business_id = $1 and reversed_at is null";
  if (from) {
    params.push(assertIsoDate(from));
    where += ` and expense_date >= $${params.length}`;
  }
  if (to) {
    params.push(assertIsoDate(to));
    where += ` and expense_date <= $${params.length}`;
  }
  const list = await rows<{
    id: string;
    category: string;
    amount: string;
    payment_method: string;
    expense_date: string;
    narration: string | null;
    receipt_note: string | null;
  }>(sql, `select id, category, amount::text, payment_method, expense_date, narration, receipt_note from expenses where ${where} order by expense_date desc limit 200`, params);
  return list.map((row) => ({ ...row, amount: String(row.amount), expense_date: dateOf(row.expense_date) }));
}

async function netLiquid(sql: Sql, businessId: string, whereDate: string, cmp: "<=" | "<", subtype?: string) {
  const params: unknown[] = [businessId, whereDate];
  let extra = "";
  if (subtype) {
    params.push(subtype);
    extra = ` and a.subtype = $3`;
  } else {
    extra = ` and a.subtype in ('CASH','BANK','UPI')`;
  }
  const row = await first<{ bal: string }>(
    sql,
    `select coalesce(sum(j.debit_amount),0) - coalesce(sum(j.credit_amount),0) as bal
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and j.posting_date ${cmp} $2 and a.category = 'ASSET' ${extra}`,
    params,
  );
  return paise(row?.bal);
}

export async function dashboard(sql: Sql, actor: Actor, preset: DatePreset, customFrom?: string, customTo?: string) {
  assertModule(actor, "desk");
  const range = resolveRange(preset, customFrom, customTo);
  const owner = actor.role === "OWNER";
  const userClause = owner ? "" : " and j.created_by = $4";
  const baseParams = owner ? [actor.businessId, range.from, range.to] : [actor.businessId, range.from, range.to, actor.userId];
  const flow = await first<{
    received: string;
    sent: string;
    inflows: string;
    outflows: string;
    commission: string;
    expenses: string;
  }>(
    sql,
    `select
      coalesce(sum(case when j.source_type = 'COLLECTION' then j.debit_amount - j.credit_amount else 0 end),0) as received,
      coalesce(sum(case when j.source_type = 'PAYOUT' then j.credit_amount - j.debit_amount else 0 end),0) as sent,
      coalesce(sum(j.debit_amount),0) as inflows,
      coalesce(sum(j.credit_amount),0) as outflows,
      0 as commission,
      0 as expenses
     from journal_entries j
     join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and a.subtype in ('CASH','BANK','UPI')
       and j.posting_date >= $2 and j.posting_date <= $3 ${userClause}`,
    baseParams,
  );
  const income = await first<{ commission: string; expenses: string }>(
    sql,
    `select
      coalesce(sum(case when a.code = '4000' then j.credit_amount - j.debit_amount else 0 end),0) as commission,
      coalesce(sum(case when a.code in ('5000','5100') then j.debit_amount - j.credit_amount else 0 end),0) as expenses
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and j.posting_date >= $2 and j.posting_date <= $3 ${userClause}`,
    baseParams,
  );
  const txnParams = owner ? [actor.businessId, range.from, range.to] : [actor.businessId, range.from, range.to, actor.userId];
  const txnScope = owner ? "" : " and created_by = $4";
  const counts = await first<{ total: number; completed: number; pending: number; partial: number; failed: number; reversed: number; withdrawals: string; expected: string }>(
    sql,
    `select count(*) filter (where true)::int as total,
      count(*) filter (where status = 'COMPLETED')::int as completed,
      count(*) filter (where status = 'PENDING')::int as pending,
      count(*) filter (where status = 'PARTIALLY_PAID')::int as partial,
      count(*) filter (where status = 'FAILED')::int as failed,
      count(*) filter (where status = 'REVERSED')::int as reversed,
      coalesce(sum(case when service_type = 'PAYMENT_WITHDRAWAL' and status <> 'REVERSED' and status <> 'FAILED' then principal_amount else 0 end),0) as withdrawals,
      coalesce(sum(case when status not in ('REVERSED','FAILED','COMPLETED') then commission_amount - commission_recognized else 0 end),0) as expected
     from txns where business_id = $1 and transaction_date >= $2 and transaction_date <= $3 ${txnScope}`,
    txnParams,
  );
  const collected = await first<{ amount: string }>(
    sql,
    `select coalesce(sum(p.commission_portion),0) as amount
     from payments p join txns t on t.id = p.transaction_id
     where p.business_id = $1 and p.payment_type = 'CUSTOMER_COLLECTION' and p.payment_status = 'POSTED'
       and p.payment_date >= $2 and p.payment_date <= $3 ${owner ? "" : "and p.recorded_by = $4"}`,
    baseParams,
  );
  const daily = await rows<{ date: string; received: string; sent: string }>(
    sql,
    `select j.posting_date as date,
      coalesce(sum(case when j.source_type = 'COLLECTION' then j.debit_amount - j.credit_amount else 0 end),0) as received,
      coalesce(sum(case when j.source_type = 'PAYOUT' then j.credit_amount - j.debit_amount else 0 end),0) as sent
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and a.subtype in ('CASH','BANK','UPI')
       and j.posting_date >= $2 and j.posting_date <= $3 ${userClause}
     group by j.posting_date order by j.posting_date`,
    baseParams,
  );
  const methods = await rows<{ method: string; amount: string }>(
    sql,
    `select payment_method as method, coalesce(sum(amount),0) as amount
     from payments
     where business_id = $1 and payment_type = 'CUSTOMER_COLLECTION' and payment_status = 'POSTED'
       and payment_date >= $2 and payment_date <= $3 ${owner ? "" : "and recorded_by = $4"}
     group by payment_method`,
    baseParams,
  );
  let balances = null;
  let banks: { name: string; balance: string }[] = [];
  let employees: { name: string; txns: number; principal: string; commission: string }[] = [];
  {
    const cash = await netLiquid(sql, actor.businessId, range.to, "<=");
    const bank = await netLiquid(sql, actor.businessId, range.to, "<=", "BANK");
    const upi = await netLiquid(sql, actor.businessId, range.to, "<=", "UPI");
    const cashOnly = await netLiquid(sql, actor.businessId, range.to, "<=", "CASH");
    const opening = await netLiquid(sql, actor.businessId, addDays(range.from, -1), "<=");
    const closing = cash;
    const receivable = paise((await first<{ bal: string }>(sql, `select coalesce(sum(case when a.code='1200' then j.debit_amount-j.credit_amount else 0 end),0) as bal from journal_entries j join ledger_accounts a on a.id=j.account_id where j.business_id=$1 and j.posting_date <= $2`, [actor.businessId, range.to]))?.bal);
    const funds = paise((await first<{ bal: string }>(sql, `select coalesce(sum(case when a.code='2000' then j.credit_amount-j.debit_amount else 0 end),0) as bal from journal_entries j join ledger_accounts a on a.id=j.account_id where j.business_id=$1 and j.posting_date <= $2`, [actor.businessId, range.to]))?.bal);
    const payable = paise((await first<{ bal: string }>(sql, `select coalesce(sum(case when a.code='2100' then j.credit_amount-j.debit_amount else 0 end),0) as bal from journal_entries j join ledger_accounts a on a.id=j.account_id where j.business_id=$1 and j.posting_date <= $2`, [actor.businessId, range.to]))?.bal);
    const deposits = paise((await first<{ bal: string }>(sql, `select coalesce(sum(case when a.code='2200' then j.credit_amount-j.debit_amount else 0 end),0) as bal from journal_entries j join ledger_accounts a on a.id=j.account_id where j.business_id=$1 and j.posting_date <= $2`, [actor.businessId, range.to]))?.bal);
    const activeBanks = await rows<{ nickname: string; bank_name: string; account_last4: string; ledger_account_id: string; is_active: boolean }>(
      sql,
      `select nickname, bank_name, account_last4, ledger_account_id, is_active from bank_accounts where business_id = $1 order by created_at asc`,
      [actor.businessId],
    );
    let activeBank = 0n;
    for (const item of activeBanks) {
      const balance = await assetBalance(sql, actor.businessId, item.ledger_account_id, range.to);
      if (item.is_active) activeBank += balance;
      banks.push({ name: `${item.bank_name} · ${item.nickname} · ${item.account_last4}`, balance: formatPaise(balance) });
    }
    const biz = await first<{ upi_active: boolean }>(sql, `select upi_active from businesses where id = $1`, [actor.businessId]);
    balances = {
      cash: formatPaise(cashOnly),
      bank: formatPaise(activeBank),
      upi: formatPaise(upi),
      available: formatPaise(cashOnly + activeBank + (biz?.upi_active ? upi : 0n)),
      receivable: formatPaise(receivable),
      fundsHeld: formatPaise(funds),
      payable: formatPaise(payable),
      deposits: formatPaise(deposits),
      opening: formatPaise(opening),
      closing: formatPaise(closing),
      cashMove: formatPaise((await netLiquid(sql, actor.businessId, range.to, "<=", "CASH")) - (await netLiquid(sql, actor.businessId, addDays(range.from, -1), "<=", "CASH"))),
      bankMove: formatPaise(bank - (await netLiquid(sql, actor.businessId, addDays(range.from, -1), "<=", "BANK"))),
      upiMove: formatPaise(upi - (await netLiquid(sql, actor.businessId, addDays(range.from, -1), "<=", "UPI"))),
    };
    if (owner) {
    const people = await rows<{ name: string; txns: number; principal: string; commission: string }>(
      sql,
      `select u.name, count(*)::int as txns, coalesce(sum(t.principal_amount),0) as principal, coalesce(sum(t.commission_amount),0) as commission
       from txns t join "user" u on u.id = t.created_by
       where t.business_id = $1 and t.transaction_date >= $2 and t.transaction_date <= $3 and t.status not in ('FAILED','REVERSED')
       group by u.name order by sum(t.commission_amount) desc`,
      [actor.businessId, range.from, range.to],
    );
    employees = people.map((person) => ({
      name: person.name,
      txns: Number(person.txns),
      principal: String(person.principal),
      commission: String(person.commission),
    }));
    }
  }
  const commission = paise(income?.commission);
  const expenses = paise(income?.expenses);
  const days = eachDate(range.from, range.to);
  const chartDays = days.length > 45 ? days.slice(-45) : days;
  const byDay = new Map(daily.map((row) => [dateOf(row.date), row]));
  return {
    role: actor.role,
    range,
    balances,
    flows: {
      inflows: formatPaise(paise(flow?.inflows)),
      outflows: formatPaise(paise(flow?.outflows)),
      commission: formatPaise(commission),
      expenses: formatPaise(expenses),
      net: formatPaise(commission - expenses),
    },
    activity: {
      received: formatPaise(paise(flow?.received)),
      sent: formatPaise(paise(flow?.sent)),
      withdrawals: formatPaise(paise(counts?.withdrawals)),
      commissionEarned: formatPaise(commission),
      commissionCollected: formatPaise(paise(collected?.amount)),
      expectedCommission: formatPaise(paise(counts?.expected)),
    },
    counts: {
      total: Number(counts?.total ?? 0),
      completed: Number(counts?.completed ?? 0),
      pending: Number(counts?.pending ?? 0),
      partial: Number(counts?.partial ?? 0),
      failed: Number(counts?.failed ?? 0),
      reversed: Number(counts?.reversed ?? 0),
    },
    daily: chartDays.map((day) => ({
      date: day.slice(5),
      received: Number(byDay.get(day)?.received ?? 0),
      sent: Number(byDay.get(day)?.sent ?? 0),
    })),
    methods: methods.map((row) => ({ method: row.method, amount: Number(row.amount) })),
    banks,
    employees,
    categories: EXPENSE_CATEGORIES,
  };
}

export async function trialBalance(sql: Sql, actor: Actor, asOf: string) {
  assertModule(actor, "reports");
  const date = assertIsoDate(asOf);
  const list = await rows<{ code: string; name: string; category: string; debit: string; credit: string }>(
    sql,
    `select a.code, a.name, a.category,
      coalesce(sum(j.debit_amount),0) as debit,
      coalesce(sum(j.credit_amount),0) as credit
     from ledger_accounts a
     left join journal_entries j on j.account_id = a.id and j.posting_date <= $2
     where a.business_id = $1
     group by a.id
     order by a.code`,
    [actor.businessId, date],
  );
  let debit = 0n;
  let credit = 0n;
  const rowsOut = list.map((row) => {
    const d = paise(row.debit);
    const c = paise(row.credit);
    debit += d;
    credit += c;
    return { code: row.code, name: row.name, category: row.category, debit: formatPaise(d), credit: formatPaise(c) };
  });
  return { asOf: date, rows: rowsOut, debit: formatPaise(debit), credit: formatPaise(credit), balanced: debit === credit };
}

export async function profitAndLoss(sql: Sql, actor: Actor, from: string, to: string) {
  assertModule(actor, "reports");
  const start = assertIsoDate(from);
  const end = assertIsoDate(to);
  const list = await rows<{ code: string; name: string; category: string; amount: string }>(
    sql,
    `select a.code, a.name, a.category,
      case when a.category = 'INCOME' then coalesce(sum(j.credit_amount - j.debit_amount),0)
           else coalesce(sum(j.debit_amount - j.credit_amount),0) end as amount
     from ledger_accounts a
     left join journal_entries j on j.account_id = a.id and j.posting_date >= $2 and j.posting_date <= $3
     where a.business_id = $1 and a.category in ('INCOME','EXPENSE')
     group by a.id order by a.code`,
    [actor.businessId, start, end],
  );
  let income = 0n;
  let expense = 0n;
  const lines = list.map((row) => {
    const amount = paise(row.amount);
    if (row.category === "INCOME") income += amount;
    else expense += amount;
    return { code: row.code, name: row.name, category: row.category, amount: formatPaise(amount) };
  });
  return { from: start, to: end, lines, income: formatPaise(income), expense: formatPaise(expense), net: formatPaise(income - expense) };
}

export async function cashFlow(sql: Sql, actor: Actor, from: string, to: string) {
  assertModule(actor, "reports");
  const start = assertIsoDate(from);
  const end = assertIsoDate(to);
  const list = await rows<{ source_type: string; inflow: string; outflow: string }>(
    sql,
    `select j.source_type,
      coalesce(sum(j.debit_amount),0) as inflow,
      coalesce(sum(j.credit_amount),0) as outflow
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and a.subtype in ('CASH','BANK','UPI')
       and j.posting_date >= $2 and j.posting_date <= $3
     group by j.source_type order by j.source_type`,
    [actor.businessId, start, end],
  );
  const opening = await netLiquid(sql, actor.businessId, addDays(start, -1), "<=");
  const closing = await netLiquid(sql, actor.businessId, end, "<=");
  return {
    from: start,
    to: end,
    opening: formatPaise(opening),
    closing: formatPaise(closing),
    lines: list.map((row) => ({
      source: row.source_type,
      inflow: formatPaise(paise(row.inflow)),
      outflow: formatPaise(paise(row.outflow)),
      net: formatPaise(paise(row.inflow) - paise(row.outflow)),
    })),
  };
}

export async function accountLedger(sql: Sql, actor: Actor, codeOrId: string, from: string, to: string) {
  assertModule(actor, "reports");
  const account = await first<{ id: string; name: string; code: string; category: string }>(
    sql,
    `select id, name, code, category from ledger_accounts where business_id = $1 and (id = $2 or code = $2)`,
    [actor.businessId, codeOrId],
  );
  if (!account) throw new BooksError("Account not found");
  const start = assertIsoDate(from);
  const end = assertIsoDate(to);
  const openingRow = await first<{ debit: string; credit: string }>(
    sql,
    `select coalesce(sum(debit_amount),0) as debit, coalesce(sum(credit_amount),0) as credit
     from journal_entries where account_id = $1 and posting_date < $2`,
    [account.id, start],
  );
  const lines = await rows<{ posting_date: string; narration: string | null; debit_amount: string; credit_amount: string; source_type: string }>(
    sql,
    `select posting_date, narration, debit_amount::text, credit_amount::text, source_type
     from journal_entries where account_id = $1 and posting_date >= $2 and posting_date <= $3
     order by posting_date, created_at`,
    [account.id, start, end],
  );
  let running = paise(openingRow?.debit) - paise(openingRow?.credit);
  if (account.category !== "ASSET" && account.category !== "EXPENSE") {
    running = paise(openingRow?.credit) - paise(openingRow?.debit);
  }
  const assetLike = account.category === "ASSET" || account.category === "EXPENSE";
  const rendered = lines.map((line) => {
    const debit = paise(line.debit_amount);
    const credit = paise(line.credit_amount);
    running += assetLike ? debit - credit : credit - debit;
    return {
      date: dateOf(line.posting_date),
      narration: line.narration,
      source: line.source_type,
      debit: formatPaise(debit),
      credit: formatPaise(credit),
      balance: formatPaise(running),
    };
  });
  return { account: { name: account.name, code: account.code }, opening: formatPaise(assetLike ? paise(openingRow?.debit) - paise(openingRow?.credit) : paise(openingRow?.credit) - paise(openingRow?.debit)), lines: rendered };
}

export async function closingPreview(sql: Sql, actor: Actor, dateInput?: string) {
  assertModule(actor, "closing");
  const date = assertIsoDate(dateInput || undefinedDate());
  const prior = addDays(date, -1);
  const opening = await netLiquid(sql, actor.businessId, prior, "<=", "CASH");
  const movement = await first<{ inn: string; out: string }>(
    sql,
    `select coalesce(sum(j.debit_amount),0) as inn, coalesce(sum(j.credit_amount),0) as out
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and a.code = '1000' and j.posting_date = $2`,
    [actor.businessId, date],
  );
  const cashIn = paise(movement?.inn);
  const cashOut = paise(movement?.out);
  const expected = opening + cashIn - cashOut;
  const banks = await rows<{ nickname: string; ledger_account_id: string }>(
    sql,
    `select nickname, ledger_account_id from bank_accounts where business_id = $1 and is_active`,
    [actor.businessId],
  );
  const bankBalances = [];
  for (const bank of banks) bankBalances.push({ name: bank.nickname, balance: formatPaise(await assetBalance(sql, actor.businessId, bank.ledger_account_id, date)) });
  const upi = await netLiquid(sql, actor.businessId, date, "<=", "UPI");
  const pending = await first<{ count: number }>(
    sql,
    `select count(*)::int as count from txns where business_id = $1 and status in ('PENDING','PARTIALLY_PAID') and transaction_date <= $2`,
    [actor.businessId, date],
  );
  const earned = await first<{ amount: string }>(
    sql,
    `select coalesce(sum(j.credit_amount - j.debit_amount),0) as amount
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and a.code = '4000' and j.posting_date = $2`,
    [actor.businessId, date],
  );
  const collected = await first<{ amount: string }>(
    sql,
    `select coalesce(sum(commission_portion),0) as amount from payments
     where business_id = $1 and payment_type = 'CUSTOMER_COLLECTION' and payment_status = 'POSTED' and payment_date = $2`,
    [actor.businessId, date],
  );
  const expenses = await first<{ amount: string }>(
    sql,
    `select coalesce(sum(amount),0) as amount from expenses where business_id = $1 and expense_date = $2 and reversed_at is null`,
    [actor.businessId, date],
  );
  const existing = await first<{ id: string }>(sql, `select id from daily_closings where business_id = $1 and closing_date = $2`, [actor.businessId, date]);
  return {
    date,
    closed: Boolean(existing),
    openingCash: formatPaise(opening),
    cashIn: formatPaise(cashIn),
    cashOut: formatPaise(cashOut),
    expectedCash: formatPaise(expected),
    banks: bankBalances,
    upi: formatPaise(upi),
    pending: Number(pending?.count ?? 0),
    commissionEarned: formatPaise(paise(earned?.amount)),
    commissionCollected: formatPaise(paise(collected?.amount)),
    expenses: formatPaise(paise(expenses?.amount)),
  };
}

export async function confirmClosing(sql: Sql, actor: Actor, input: { date: string; actualCash: string; notes?: string; idempotencyKey: string }) {
  assertModule(actor, "closing");
  const key = idemKey(input.idempotencyKey);
  await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const preview = await closingPreview(sql, actor, input.date);
  if (preview.closed) throw new BooksError("This day is already closed");
  const actual = parseMoney(input.actualCash);
  if (actual < 0n) throw new BooksError("Cash count cannot be negative");
  const expected = parseMoney(preview.expectedCash);
  const variance = actual - expected;
  const idValue = nid();
  await sql.query(
    `insert into daily_closings (
      id, business_id, closing_date, opening_cash, cash_in, cash_out, expected_cash, actual_cash, variance,
      bank_balances_json, upi_balance, pending_count, commission_earned, commission_collected, expenses, notes, closed_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [
      idValue,
      actor.businessId,
      preview.date,
      preview.openingCash,
      preview.cashIn,
      preview.cashOut,
      preview.expectedCash,
      formatPaise(actual),
      formatPaise(variance),
      JSON.stringify(preview.banks),
      preview.upi,
      preview.pending,
      preview.commissionEarned,
      preview.commissionCollected,
      preview.expenses,
      clip(input.notes, 400, "Notes") || null,
      actor.userId,
    ],
  );
  await remember(sql, actor.businessId, key, "closing", idValue);
  await audit(sql, actor, "closing.confirm", "daily_closing", idValue, { date: preview.date, variance: formatPaise(variance) });
  return { id: idValue, variance: formatPaise(variance), replayed: false };
}

export async function listClosings(sql: Sql, actor: Actor) {
  assertModule(actor, "closing");
  const list = await rows<{
    id: string;
    closing_date: string;
    expected_cash: string;
    actual_cash: string;
    variance: string;
    notes: string | null;
  }>(sql, `select id, closing_date, expected_cash::text, actual_cash::text, variance::text, notes from daily_closings where business_id = $1 order by closing_date desc limit 60`, [actor.businessId]);
  return list.map((row) => ({ ...row, closing_date: dateOf(row.closing_date), expected_cash: String(row.expected_cash), actual_cash: String(row.actual_cash), variance: String(row.variance) }));
}

export async function inviteEmployee(sql: Sql, actor: Actor, email: string, moduleIds: string[]) {
  assertOwner(actor);
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new BooksError("Enter a valid email");
  const modules = serializeModules(moduleIds);
  if (modules === "-") throw new BooksError("Select at least one module");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const code = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  const inviteId = nid();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await sql.query(
    `insert into invitations (id, business_id, email, code, created_by, expires_at, modules) values ($1,$2,$3,$4,$5,$6,$7)`,
    [inviteId, actor.businessId, normalized, code, actor.userId, expires, modules],
  );
  await audit(sql, actor, "employee.invite", "invitation", inviteId, { email: normalized, modules });
  return { id: inviteId, code, email: normalized, expires, modules: parseModules(modules) };
}

export async function acceptInvite(sql: Sql, userId: string, email: string, code: string) {
  const existing = await first(sql, `select id from memberships where user_id = $1`, [userId]);
  if (existing) throw new BooksError("This sign-in already belongs to a business");
  const invite = await first<{ id: string; business_id: string; email: string; status: string; expires_at: string; modules: string }>(
    sql,
    `select id, business_id, email, status, expires_at, modules from invitations where code = $1 for update`,
    [code.trim().toUpperCase()],
  );
  if (!invite || invite.status !== "PENDING") throw new BooksError("Invite code is not valid");
  if (new Date(invite.expires_at).getTime() < Date.now()) throw new BooksError("Invite code has expired");
  if (invite.email !== email.trim().toLowerCase()) throw new BooksError("Sign in with the invited email address");
  await sql.query(
    `insert into memberships (id, business_id, user_id, role, modules) values ($1,$2,$3,'EMPLOYEE',$4)`,
    [nid(), invite.business_id, userId, invite.modules || ""],
  );
  await sql.query(`update invitations set status = 'ACCEPTED', accepted_by = $2 where id = $1`, [invite.id, userId]);
  await audit(sql, { userId, businessId: invite.business_id }, "employee.join", "invitation", invite.id);
  return { businessId: invite.business_id };
}

export async function listEmployees(sql: Sql, actor: Actor) {
  assertOwner(actor);
  const people = await rows<{ id: string; user_id: string; role: string; status: string; name: string; email: string; modules: string }>(
    sql,
    `select m.id, m.user_id, m.role, m.status, m.modules, u.name, u.email
     from memberships m join "user" u on u.id = m.user_id
     where m.business_id = $1 order by m.created_at asc`,
    [actor.businessId],
  );
  const invites = await rows<{ id: string; email: string; code: string; status: string; expires_at: string; modules: string }>(
    sql,
    `select id, email, code, status, expires_at, modules from invitations where business_id = $1 order by created_at desc limit 30`,
    [actor.businessId],
  );
  return {
    people: people.map((person) => ({
      ...person,
      modules: person.role === "OWNER" ? allModules() : parseModules(person.modules),
    })),
    invites: invites.map((row) => ({ ...row, modules: parseModules(row.modules), expires_at: stamp(row.expires_at) })),
  };
}

export async function updateEmployeeModules(sql: Sql, actor: Actor, membershipId: string, moduleIds: string[]) {
  assertOwner(actor);
  const modules = serializeModules(moduleIds);
  if (modules === "-") throw new BooksError("Select at least one module");
  const member = await first<{ id: string; role: string }>(
    sql,
    `select id, role from memberships where id = $1 and business_id = $2`,
    [membershipId, actor.businessId],
  );
  if (!member) throw new BooksError("Employee not found");
  if (member.role === "OWNER") throw new BooksError("The owner already has every module");
  await sql.query(`update memberships set modules = $2 where id = $1`, [membershipId, modules]);
  await audit(sql, actor, "employee.modules", "membership", membershipId, { modules });
  return { modules: parseModules(modules) };
}

export async function deactivateEmployee(sql: Sql, actor: Actor, membershipId: string) {
  assertOwner(actor);
  const member = await first<{ id: string; user_id: string; role: string }>(
    sql,
    `select id, user_id, role from memberships where id = $1 and business_id = $2`,
    [membershipId, actor.businessId],
  );
  if (!member) throw new BooksError("Employee not found");
  if (member.role === "OWNER") throw new BooksError("The owner account stays active");
  await sql.query(`update memberships set status = 'INACTIVE' where id = $1`, [membershipId]);
  await audit(sql, actor, "employee.deactivate", "membership", membershipId);
  return { ok: true };
}

export async function listAudit(sql: Sql, actor: Actor) {
  assertModule(actor, "audit");
  const list = await rows<{ id: string; action: string; entity_type: string; entity_id: string | null; metadata: string | null; created_at: string; name: string }>(
    sql,
    `select a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at, u.name
     from audit_logs a left join "user" u on u.id = a.actor_user_id
     where a.business_id = $1 order by a.created_at desc limit 100`,
    [actor.businessId],
  );
  return list.map((row) => ({
    id: row.id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: row.metadata,
    at: stamp(row.created_at),
    actor: row.name,
  }));
}

export async function listServices(sql: Sql, actor: Actor) {
  assertModule(actor, "commission");
  const list = await rows<{ service_type: string; enabled: boolean; calc: string; rate: string; fixed_amount: string; earned: string; pending: string; entries: number }>(
    sql,
    `select s.service_type, s.enabled, s.calc, s.rate::text, s.fixed_amount::text,
        coalesce(sum(case when t.status not in ('FAILED','REVERSED') then t.commission_recognized else 0 end),0)::text as earned,
        coalesce(sum(case when t.status not in ('FAILED','REVERSED') then t.commission_amount - t.commission_recognized else 0 end),0)::text as pending,
        count(t.id) filter (where t.status not in ('FAILED','REVERSED'))::int as entries
     from service_settings s
     left join txns t on t.business_id = s.business_id and t.service_type = s.service_type
     where s.business_id = $1
     group by s.service_type, s.enabled, s.calc, s.rate, s.fixed_amount
     order by s.service_type`,
    [actor.businessId],
  );
  return list.map((row) => ({
    serviceType: row.service_type,
    enabled: row.enabled,
    calc: row.calc,
    rate: String(row.rate),
    fixed: String(row.fixed_amount),
    earned: String(row.earned),
    pending: String(row.pending),
    entries: Number(row.entries ?? 0),
  }));
}

export async function saveService(
  sql: Sql,
  actor: Actor,
  input: { serviceType: string; enabled: boolean; calc: string; rate: string; fixed: string },
) {
  assertOwner(actor);
  if (!isServiceType(input.serviceType)) throw new BooksError("Choose a service");
  const calc = input.calc === "FIXED" ? "FIXED" : "PERCENT";
  const rate = parseRate(input.rate || "0");
  const fixed = parseMoney(input.fixed || "0");
  if (fixed < 0n) throw new BooksError("Fixed commission cannot be negative");
  await sql.query(
    `insert into service_settings (business_id, service_type, enabled, calc, rate, fixed_amount)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (business_id, service_type) do update set enabled = $3, calc = $4, rate = $5, fixed_amount = $6`,
    [actor.businessId, input.serviceType, input.enabled, calc, formatRate(rate), formatPaise(fixed)],
  );
  await audit(sql, actor, "commission.rule", "service", input.serviceType, { calc, rate: formatRate(rate), fixed: formatPaise(fixed), enabled: input.enabled });
  return { ok: true };
}

export async function listCards(sql: Sql, actor: Actor) {
  assertModule(actor, "cards");
  const list = await rows<{
    id: string;
    owner_name: string;
    owner_mobile: string | null;
    bank_name: string;
    last4: string;
    credit_limit: string;
    billing_day: number;
    due_day: number;
    is_active: boolean;
    used: string;
  }>(
    sql,
    `select c.id, c.owner_name, c.owner_mobile, c.bank_name, c.last4, c.credit_limit::text, c.billing_day, c.due_day, c.is_active,
        (coalesce(sum(case when e.event_type = 'USAGE' then e.amount else 0 end),0)
         - coalesce(sum(case when e.event_type = 'BILL_PAYMENT' then e.amount else 0 end),0))::text as used
     from credit_cards c
     left join card_events e on e.card_id = c.id
     where c.business_id = $1
     group by c.id
     order by c.owner_name, c.bank_name`,
    [actor.businessId],
  );
  const today = undefinedDate();
  return list.map((row) => ({
    id: row.id,
    ownerName: row.owner_name,
    ownerMobile: row.owner_mobile,
    bankName: row.bank_name,
    last4: row.last4,
    limit: String(row.credit_limit),
    used: String(row.used),
    available: formatPaise(paise(row.credit_limit) - paise(row.used)),
    billingDay: Number(row.billing_day),
    dueDay: Number(row.due_day),
    nextDue: nextMonthDay(today, Number(row.due_day)),
    active: row.is_active,
  }));
}

function nextMonthDay(today: string, day: number): string {
  const [yearText, monthText, dayText] = today.split("-");
  let year = Number(yearText);
  let month = Number(monthText);
  if (Number(dayText) > day) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export async function saveCard(
  sql: Sql,
  actor: Actor,
  input: { ownerName: string; ownerMobile?: string; bankName: string; last4: string; limit: string; billingDay: string; dueDay: string },
) {
  assertModule(actor, "cards");
  const billing = Number(input.billingDay);
  const due = Number(input.dueDay);
  if (!Number.isInteger(billing) || billing < 1 || billing > 28) throw new BooksError("Billing day must be from 1 to 28");
  if (!Number.isInteger(due) || due < 1 || due > 28) throw new BooksError("Due day must be from 1 to 28");
  const last4 = input.last4.replace(/\D/g, "").slice(-4);
  if (last4.length !== 4) throw new BooksError("Enter the last 4 digits");
  const limit = parseMoney(input.limit || "0");
  if (limit < 0n) throw new BooksError("Limit cannot be negative");
  const id = nid();
  await sql.query(
    `insert into credit_cards (id, business_id, owner_name, owner_mobile, bank_name, last4, credit_limit, billing_day, due_day, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, actor.businessId, clip(input.ownerName, 120, "Owner"), input.ownerMobile ? normalizeMobile(input.ownerMobile) : null, clip(input.bankName, 80, "Bank"), last4, formatPaise(limit), billing, due, actor.userId],
  );
  await audit(sql, actor, "card.create", "credit_card", id);
  return { id };
}

async function cardUsed(sql: Sql, businessId: string, cardId: string): Promise<bigint> {
  const row = await first<{ used: string }>(
    sql,
    `select (coalesce(sum(case when event_type = 'USAGE' then amount else 0 end),0)
            - coalesce(sum(case when event_type = 'BILL_PAYMENT' then amount else 0 end),0))::text as used
     from card_events where business_id = $1 and card_id = $2`,
    [businessId, cardId],
  );
  return paise(row?.used);
}

export async function useCard(sql: Sql, actor: Actor, input: { cardId: string; amount: string; date: string; narration?: string; idempotencyKey: string }) {
  assertModule(actor, "cards");
  const key = idemKey(input.idempotencyKey);
  await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const card = await first<{ id: string; credit_limit: string; is_active: boolean }>(
    sql,
    `select id, credit_limit::text, is_active from credit_cards where id = $1 and business_id = $2 for update`,
    [input.cardId, actor.businessId],
  );
  if (!card || !card.is_active) throw new BooksError("Card not found");
  const amount = parsePositiveMoney(input.amount);
  const used = await cardUsed(sql, actor.businessId, card.id);
  if (used + amount > paise(card.credit_limit)) throw new BooksError("This usage is above the card limit");
  const sys = await systemIds(sql, actor.businessId);
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 240, "Narration") || "Credit card usage";
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "CARD_USAGE",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(cardUsageLines(amount), sys),
  });
  const id = nid();
  await sql.query(
    `insert into card_events (id, business_id, card_id, event_type, amount, event_date, narration, journal_group_id, recorded_by)
     values ($1,$2,$3,'USAGE',$4,$5,$6,$7,$8)`,
    [id, actor.businessId, card.id, formatPaise(amount), date, narration, groupId, actor.userId],
  );
  await remember(sql, actor.businessId, key, "card_usage", id);
  await audit(sql, actor, "card.use", "credit_card", card.id, { amount: formatPaise(amount) });
  return { id, replayed: false };
}

export async function payCard(sql: Sql, actor: Actor, input: { cardId: string; amount: string; method: string; bankAccountId?: string; date: string; narration?: string; idempotencyKey: string }) {
  assertModule(actor, "cards");
  const key = idemKey(input.idempotencyKey);
  const biz = await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  const card = await first<{ id: string }>(sql, `select id from credit_cards where id = $1 and business_id = $2 for update`, [input.cardId, actor.businessId]);
  if (!card) throw new BooksError("Card not found");
  const amount = parsePositiveMoney(input.amount);
  const used = await cardUsed(sql, actor.businessId, card.id);
  if (amount > used) throw new BooksError("Payment is more than the card outstanding");
  const asset = await resolveAsset(sql, actor.businessId, input.method, input.bankAccountId);
  await assertSpendable(sql, biz, asset.accountId, amount);
  const sys = await systemIds(sql, actor.businessId);
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 240, "Narration") || "Credit card bill payment";
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "CARD_PAYMENT",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(cardPaymentLines(amount), { ...sys, ASSET: asset.accountId }),
  });
  const id = nid();
  await sql.query(
    `insert into card_events (id, business_id, card_id, event_type, amount, event_date, narration, journal_group_id, recorded_by)
     values ($1,$2,$3,'BILL_PAYMENT',$4,$5,$6,$7,$8)`,
    [id, actor.businessId, card.id, formatPaise(amount), date, narration, groupId, actor.userId],
  );
  await insertPayment(sql, {
    businessId: actor.businessId,
    accountId: asset.accountId,
    paymentType: "CARD_BILL",
    method: asset.method,
    amount,
    date,
    narration,
    groupId,
    userId: actor.userId,
  });
  await remember(sql, actor.businessId, key, "card_payment", id);
  await audit(sql, actor, "card.pay", "credit_card", card.id, { amount: formatPaise(amount) });
  return { id, replayed: false };
}

export async function createIncome(
  sql: Sql,
  actor: Actor,
  input: { category: string; amount: string; method: string; bankAccountId?: string; date: string; narration?: string; idempotencyKey: string },
) {
  assertModule(actor, "expenses");
  const key = idemKey(input.idempotencyKey);
  await lockBusiness(sql, actor.businessId);
  const seen = await replay(sql, actor.businessId, key);
  if (seen) return { id: seen, replayed: true };
  if (!INCOME_CATEGORIES.includes(input.category as (typeof INCOME_CATEGORIES)[number])) throw new BooksError("Choose an income category");
  const amount = parsePositiveMoney(input.amount);
  const asset = await resolveAsset(sql, actor.businessId, input.method, input.bankAccountId);
  const sys = await systemIds(sql, actor.businessId);
  const date = assertIsoDate(input.date);
  const narration = clip(input.narration, 300, "Narration") || input.category;
  const id = nid();
  const groupId = await postJournal(sql, {
    businessId: actor.businessId,
    date,
    sourceType: "INCOME",
    narration,
    createdBy: actor.userId,
    lines: mapPostings(otherIncomeLines(amount), { ...sys, ASSET: asset.accountId }),
  });
  await sql.query(
    `insert into other_income (id, business_id, category, amount, account_id, payment_method, income_date, narration, journal_group_id, recorded_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, actor.businessId, input.category, formatPaise(amount), asset.accountId, asset.method, date, narration, groupId, actor.userId],
  );
  await remember(sql, actor.businessId, key, "income", id);
  await audit(sql, actor, "income.create", "income", id, { category: input.category, amount: formatPaise(amount) });
  return { id, replayed: false };
}

export async function listIncome(sql: Sql, actor: Actor) {
  assertModule(actor, "expenses");
  const list = await rows<{ id: string; category: string; amount: string; income_date: string; narration: string | null; payment_method: string }>(
    sql,
    `select id, category, amount::text, income_date, narration, payment_method from other_income
     where business_id = $1 and reversed_at is null order by income_date desc limit 100`,
    [actor.businessId],
  );
  return list.map((row) => ({ ...row, amount: String(row.amount), income_date: dateOf(row.income_date) }));
}

export async function deskReport(sql: Sql, actor: Actor, kind: string, from: string, to: string) {
  assertModule(actor, "reports");
  const start = assertIsoDate(from);
  const end = assertIsoDate(to);
  const preparedAt = new Date().toISOString();
  const base = { preparedBy: actor.name, preparedAt, from: start, to: end };
  if (kind === "transactions") {
    const list = await rows<{ id: string; name: string | null; service_type: string; principal_amount: string; commission_amount: string; status: string; reference_number: string | null }>(
      sql,
      `select t.id, c.name, t.service_type, t.principal_amount::text, t.commission_amount::text, t.status, t.reference_number
       from txns t left join customers c on c.id = t.customer_id
       where t.business_id = $1 and t.transaction_date >= $2 and t.transaction_date <= $3
       order by t.transaction_date desc limit 300`,
      [actor.businessId, start, end],
    );
    return {
      ...base,
      title: "Transaction report",
      columns: ["Id", "Customer", "Type", "Principal", "Commission", "Status", "UTR"],
      rows: list.map((row) => [row.id.slice(0, 8), row.name ?? "", row.service_type, String(row.principal_amount), String(row.commission_amount), row.status, row.reference_number ?? ""]),
    };
  }
  if (kind === "customers" || kind === "udhaari") {
    const list = await rows<{ person_name: string; due_type: string; original_amount: string; outstanding_amount: string; due_date: string | null; status: string }>(
      sql,
      `select person_name, due_type, original_amount::text, outstanding_amount::text, due_date, status
       from money_dues where business_id = $1 ${kind === "customers" ? "and due_type = 'RECEIVABLE'" : ""}
       order by person_name limit 300`,
      [actor.businessId],
    );
    const today = undefinedDate();
    return {
      ...base,
      title: kind === "customers" ? "Customer outstanding" : "Udhaari report",
      columns: ["Party", "Direction", "Original", "Pending", "Due", "Overdue", "Status"],
      rows: list.map((row) => {
        const due = row.due_date ? dateOf(row.due_date) : "";
        return [row.person_name, row.due_type, String(row.original_amount), String(row.outstanding_amount), due, due && due < today && row.status !== "SETTLED" ? "Yes" : "", row.status];
      }),
    };
  }
  if (kind === "cards") {
    const cards = await rows<{ owner_name: string; bank_name: string; last4: string; credit_limit: string; used: string; due_day: number }>(
      sql,
      `select c.owner_name, c.bank_name, c.last4, c.credit_limit::text, c.due_day,
          (coalesce(sum(case when e.event_type = 'USAGE' then e.amount else 0 end),0)
           - coalesce(sum(case when e.event_type = 'BILL_PAYMENT' then e.amount else 0 end),0))::text as used
       from credit_cards c left join card_events e on e.card_id = c.id
       where c.business_id = $1 group by c.id`,
      [actor.businessId],
    );
    const today = undefinedDate();
    return {
      ...base,
      title: "Credit card outstanding",
      columns: ["Owner", "Bank", "Last4", "Limit", "Used", "Due"],
      rows: cards.map((card) => [card.owner_name, card.bank_name, card.last4, String(card.credit_limit), String(card.used), nextMonthDay(today, Number(card.due_day))]),
    };
  }
  if (kind === "bank") {
    const banks = await rows<{ nickname: string; ledger_account_id: string; account_last4: string }>(
      sql,
      `select nickname, ledger_account_id, account_last4 from bank_accounts where business_id = $1`,
      [actor.businessId],
    );
    const rowsOut: string[][] = [];
    for (const bank of banks) {
      const closing = await assetBalance(sql, actor.businessId, bank.ledger_account_id, end);
      rowsOut.push([bank.nickname, bank.account_last4, formatPaise(closing)]);
    }
    return { ...base, title: "Bank report", columns: ["Bank", "Last4", "Closing"], rows: rowsOut };
  }
  const cashId = await accountId(sql, actor.businessId, "1000");
  const opening = await assetBalance(sql, actor.businessId, cashId, addDays(start, -1));
  const movement = await first<{ inn: string; out: string }>(
    sql,
    `select coalesce(sum(debit_amount),0)::text as inn, coalesce(sum(credit_amount),0)::text as out
     from journal_entries where business_id = $1 and account_id = $2 and posting_date >= $3 and posting_date <= $4`,
    [actor.businessId, cashId, start, end],
  );
  const cashIn = paise(movement?.inn);
  const cashOut = paise(movement?.out);
  const expected = opening + cashIn - cashOut;
  if (kind === "cash") {
    return {
      ...base,
      title: "Cash report",
      columns: ["Item", "Amount"],
      rows: [
        ["Opening cash", formatPaise(opening)],
        ["Cash in", formatPaise(cashIn)],
        ["Cash out", formatPaise(cashOut)],
        ["Expected closing", formatPaise(expected)],
        ["Actual closing", formatPaise(await assetBalance(sql, actor.businessId, cashId, end))],
      ],
    };
  }
  const income = await first<{ commission: string; other: string; expenses: string }>(
    sql,
    `select
       coalesce(sum(case when a.code = '4000' then j.credit_amount - j.debit_amount else 0 end),0)::text as commission,
       coalesce(sum(case when a.code = '4100' then j.credit_amount - j.debit_amount else 0 end),0)::text as other,
       coalesce(sum(case when a.code in ('5000','5100') then j.debit_amount - j.credit_amount else 0 end),0)::text as expenses
     from journal_entries j join ledger_accounts a on a.id = j.account_id
     where j.business_id = $1 and j.posting_date >= $2 and j.posting_date <= $3`,
    [actor.businessId, start, end],
  );
  const commission = paise(income?.commission);
  const other = paise(income?.other);
  const expenses = paise(income?.expenses);
  if (kind === "profit") {
    return {
      ...base,
      title: "Profit and commission",
      columns: ["Item", "Amount"],
      rows: [
        ["Commission earned", formatPaise(commission)],
        ["Other income", formatPaise(other)],
        ["Expenses", formatPaise(expenses)],
        ["Net profit", formatPaise(commission + other - expenses)],
      ],
    };
  }
  const txnCount = await first<{ count: number }>(
    sql,
    `select count(*)::int as count from txns where business_id = $1 and transaction_date >= $2 and transaction_date <= $3 and status not in ('FAILED','REVERSED')`,
    [actor.businessId, start, end],
  );
  return {
    ...base,
    title: "Daily business report",
    columns: ["Item", "Amount"],
    rows: [
      ["Opening cash", formatPaise(opening)],
      ["Transactions", String(txnCount?.count ?? 0)],
      ["Commission", formatPaise(commission)],
      ["Other income", formatPaise(other)],
      ["Expenses", formatPaise(expenses)],
      ["Closing cash", formatPaise(expected)],
    ],
  };
}

export { EXPENSE_CATEGORIES };
