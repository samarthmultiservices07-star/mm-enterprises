import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";
import type { DatePreset } from "./dates";
import { asBooksError, BooksError } from "./errors";
import type { Actor } from "./engine";
import { isServiceType, type ServiceType } from "./services";

type Bag = Record<string, unknown>;

function bag(input: unknown): Bag {
  return input && typeof input === "object" ? (input as Bag) : {};
}
function str(value: unknown) {
  return typeof value === "string" ? value : "";
}
function modulesOf(input: unknown) {
  const raw = bag(input).modules;
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
}

async function engine() {
  return import("./engine");
}

function ok<T>(data: T) {
  return { ok: true as const, data };
}
function fail(error: unknown) {
  return { ok: false as const, error: asBooksError(error).message };
}

async function read<T>(userId: string, fn: (sql: Sql, actor: Actor) => Promise<T>) {
  try {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const actor = await (await engine()).loadActor(sql, userId);
    if (!actor) throw new BooksError("Open a business first");
    return ok(await fn(sql, actor));
  } catch (error) {
    return fail(error);
  }
}

async function write<T>(userId: string, fn: (sql: Sql, actor: Actor) => Promise<T>) {
  try {
    const { withTransaction } = await import("@/lib/db");
    return ok(await withTransaction(async (sql) => {
      const actor = await (await engine()).loadActor(sql, userId);
      if (!actor) throw new BooksError("Open a business first");
      return fn(sql, actor);
    }));
  } catch (error) {
    return fail(error);
  }
}

async function writeUser<T>(userId: string, fn: (sql: Sql) => Promise<T>) {
  try {
    const { withTransaction } = await import("@/lib/db");
    return ok(await withTransaction((sql) => fn(sql)));
  } catch (error) {
    return fail(error);
  }
}

export const getPublicProfile = createServerFn({ method: "GET" }).handler(async () => {
  const { getSql } = await import("@/lib/db");
  return (await engine()).getPublicProfile(await getSql());
});

export const getContext = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    try {
      const { getSql } = await import("@/lib/db");
      return ok(await (await engine()).sessionView(await getSql(), context.userId));
    } catch (error) {
      return fail(error);
    }
  });

export const createBusiness = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return writeUser(context.userId, (sql) => engine().then((mod) => mod.createBusiness(sql, context.userId, {
    name: str(input.name), phone: str(input.phone), address: str(input.address), openingCash: str(input.openingCash),
    upiName: str(input.upiName), upiVpa: str(input.upiVpa), openingUpi: str(input.openingUpi), commissionRate: str(input.commissionRate),
    idempotencyKey: str(input.idempotencyKey),
  })));
});

export const acceptInvite = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  const { getSql } = await import("@/lib/db");
  const user = await (await getSql()).query<{ email: string }>(`select email from "user" where id = $1`, [context.userId]);
  return writeUser(context.userId, (sql) => engine().then((mod) => mod.acceptInvite(sql, context.userId, user[0]?.email ?? "", str(input.code))));
});

export const updateSettings = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.updateSettings(sql, actor, {
    name: str(input.name), phone: str(input.phone), email: str(input.email), address: str(input.address),
    commissionRate: str(input.commissionRate), recognition: str(input.recognition), allowOverdraft: typeof input.allowOverdraft === "boolean" ? input.allowOverdraft : undefined,
    upiName: str(input.upiName), upiVpa: str(input.upiVpa), upiActive: typeof input.upiActive === "boolean" ? input.upiActive : undefined,
    gst: str(input.gst), ownerName: str(input.ownerName), defaultCreditLimit: str(input.defaultCreditLimit), defaultDueDays: str(input.defaultDueDays),
  })));
});

export const saveBank = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  if (str(input.id)) {
    return write(context.userId, (sql, actor) => engine().then((mod) => mod.updateBank(sql, actor, str(input.id), {
      isActive: typeof input.isActive === "boolean" ? input.isActive : undefined,
      nickname: str(input.nickname) || undefined,
      bankName: str(input.bankName) || undefined,
      holderName: str(input.holderName) || undefined,
      ifsc: str(input.ifsc) || undefined,
      branch: str(input.branch) || undefined,
    })));
  }
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.createBank(sql, actor, {
    bankName: str(input.bankName), holderName: str(input.holderName), accountNumber: str(input.accountNumber), ifsc: str(input.ifsc),
    branch: str(input.branch), nickname: str(input.nickname), openingBalance: str(input.openingBalance), idempotencyKey: str(input.idempotencyKey),
  })));
});

export const revealBank = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.revealBank(sql, actor, str(bag(data).id)))));
export const listSources = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listSources(sql, actor))));
export const postOpening = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.postOpening(sql, actor, { target: str(input.target) === "UPI" ? "UPI" : "CASH", amount: str(input.amount), date: str(input.date), idempotencyKey: str(input.idempotencyKey) })));
});
export const postAdjustment = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.postAdjustment(sql, actor, {
    target: str(input.target) === "UPI" ? "UPI" : str(input.target) === "BANK" ? "BANK" : "CASH", bankAccountId: str(input.bankAccountId), increase: input.increase !== false && input.increase !== "no",
    amount: str(input.amount), narration: str(input.narration), date: str(input.date), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const transferFunds = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.transferFunds(sql, actor, {
    sourceMethod: str(input.sourceMethod), sourceBankId: str(input.sourceBankId), destMethod: str(input.destMethod), destBankId: str(input.destBankId),
    amount: str(input.amount), date: str(input.date), reference: str(input.reference), narration: str(input.narration), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const saveCustomer = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.saveCustomer(sql, actor, {
    id: str(input.id) || undefined, name: str(input.name), mobile: str(input.mobile), email: str(input.email), address: str(input.address), notes: str(input.notes),
    kind: str(input.kind), creditLimit: str(input.creditLimit), dueDays: str(input.dueDays),
  })));
});
export const listCustomers = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listCustomers(sql, actor, str(bag(data).search), str(bag(data).view)))));
export const createTransaction = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  const leg = (value: unknown) => {
    const row = bag(value);
    return str(row.amount)
      ? { amount: str(row.amount), method: str(row.method) || "CASH", bankAccountId: str(row.bankAccountId) || undefined, reference: str(row.reference), date: str(input.date) }
      : null;
  };
  const rawService = str(input.serviceType);
  const serviceType: ServiceType = isServiceType(rawService) ? rawService : "PAYMENT_TRANSFER";
  const workflowType = str(input.workflowType) === "BUSINESS_FIRST" ? "BUSINESS_FIRST" : "CUSTOMER_FIRST";
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.createTransaction(sql, actor, {
    serviceType, workflowType, customerName: str(input.customerName), customerMobile: str(input.customerMobile),
    principal: str(input.principal), commissionRate: str(input.commissionRate), date: str(input.date), narration: str(input.narration), reference: str(input.reference),
    beneficiaryName: str(input.beneficiaryName), beneficiaryAccount: str(input.beneficiaryAccount), beneficiaryIfsc: str(input.beneficiaryIfsc), beneficiaryUpi: str(input.beneficiaryUpi),
    collection: leg(input.collection), payout: leg(input.payout), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const postCollection = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.postCollection(sql, actor, str(input.id), {
    amount: str(input.amount), method: str(input.method), bankAccountId: str(input.bankAccountId), date: str(input.date), reference: str(input.reference), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const postPayout = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.postPayout(sql, actor, str(input.id), {
    amount: str(input.amount), method: str(input.method), bankAccountId: str(input.bankAccountId), date: str(input.date), reference: str(input.reference), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const failTransaction = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.failTransaction(sql, actor, str(bag(data).id)))));
export const reverseTransaction = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.reverseTransaction(sql, actor, str(bag(data).id), str(bag(data).idempotencyKey)))));
export const listTransactions = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return read(context.userId, (sql, actor) => engine().then((mod) => mod.listTransactions(sql, actor, {
    q: str(input.q),
    serviceType: str(input.serviceType),
    limit: 80,
  })));
});
export const transactionDetail = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.transactionDetail(sql, actor, str(bag(data).id)))));
export const createDue = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  const kind = str(input.kind);
  const dueKind = kind === "PAYABLE" || kind === "CUSTOMER_DEPOSIT" ? kind : "RECEIVABLE";
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.createDue(sql, actor, {
    kind: dueKind, personName: str(input.personName), mobile: str(input.mobile), amount: str(input.amount), method: str(input.method) || "CASH",
    bankAccountId: str(input.bankAccountId), date: str(input.date), dueDate: str(input.dueDate), narration: str(input.narration),
    partyKind: str(input.partyKind), contact: str(input.contact), collector: str(input.collector), override: input.override === true,
    idempotencyKey: str(input.idempotencyKey),
  })));
});
export const settleDue = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.settleDue(sql, actor, str(input.id), {
    amount: str(input.amount), method: str(input.method), bankAccountId: str(input.bankAccountId), date: str(input.date), reference: str(input.reference), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const listDues = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listDues(sql, actor))));
export const createExpense = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.createExpense(sql, actor, {
    category: str(input.category), amount: str(input.amount), method: str(input.method), bankAccountId: str(input.bankAccountId),
    date: str(input.date), narration: str(input.narration), receiptNote: str(input.receiptNote), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const listExpenses = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listExpenses(sql, actor))));
export const getDashboard = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return read(context.userId, (sql, actor) => engine().then((mod) => mod.dashboard(sql, actor, (str(input.preset) || "today") as DatePreset, str(input.from), str(input.to))));
});
export const runReport = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return read(context.userId, (sql, actor) => engine().then((mod) => mod.trialBalance(sql, actor, str(input.asOf))));
});
export const closingPreview = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.closingPreview(sql, actor, str(bag(data).date)))));
export const confirmClosing = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.confirmClosing(sql, actor, { date: str(input.date), actualCash: str(input.actualCash), notes: str(input.notes), idempotencyKey: str(input.idempotencyKey) })));
});
export const listClosings = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listClosings(sql, actor))));
export const inviteEmployee = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.inviteEmployee(sql, actor, str(bag(data).email), modulesOf(data)))));
export const updateEmployeeModules = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.updateEmployeeModules(sql, actor, str(bag(data).id), modulesOf(data)))));
export const listEmployees = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listEmployees(sql, actor))));
export const deactivateEmployee = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => write(context.userId, (sql, actor) => engine().then((mod) => mod.deactivateEmployee(sql, actor, str(bag(data).id)))));
export const listAudit = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listAudit(sql, actor))));
export const listServices = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listServices(sql, actor))));
export const saveService = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.saveService(sql, actor, {
    serviceType: str(input.serviceType), enabled: input.enabled !== false, calc: str(input.calc), rate: str(input.rate), fixed: str(input.fixed),
  })));
});
export const listCards = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listCards(sql, actor))));
export const saveCard = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.saveCard(sql, actor, {
    ownerName: str(input.ownerName), ownerMobile: str(input.ownerMobile), bankName: str(input.bankName), last4: str(input.last4),
    limit: str(input.limit), billingDay: str(input.billingDay), dueDay: str(input.dueDay),
  })));
});
export const useCard = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.useCard(sql, actor, {
    cardId: str(input.cardId), amount: str(input.amount), date: str(input.date), narration: str(input.narration), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const payCard = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.payCard(sql, actor, {
    cardId: str(input.cardId), amount: str(input.amount), method: str(input.method) || "CASH", bankAccountId: str(input.bankAccountId),
    date: str(input.date), narration: str(input.narration), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const createIncome = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return write(context.userId, (sql, actor) => engine().then((mod) => mod.createIncome(sql, actor, {
    category: str(input.category), amount: str(input.amount), method: str(input.method) || "CASH", bankAccountId: str(input.bankAccountId),
    date: str(input.date), narration: str(input.narration), idempotencyKey: str(input.idempotencyKey),
  })));
});
export const listIncome = createServerFn({ method: "GET" }).middleware([authMiddleware]).handler(async ({ context }) => read(context.userId, (sql, actor) => engine().then((mod) => mod.listIncome(sql, actor))));
export const deskReport = createServerFn({ method: "POST" }).middleware([authMiddleware]).validator((input: unknown) => input).handler(async ({ data, context }) => {
  const input = bag(data);
  return read(context.userId, (sql, actor) => engine().then((mod) => mod.deskReport(sql, actor, str(input.kind) || "daily", str(input.from), str(input.to))));
});

const THEME_VALUES = ["LIGHT", "DARK", "DARK_GREEN"] as const;

export const getMyTheme = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    try {
      const { getSql } = await import("@/lib/db");
      const rows = await (await getSql()).query<{ theme: string }>(`select theme from user_preferences where user_id = $1`, [context.userId]);
      const theme = rows[0]?.theme;
      return { ok: true as const, data: { theme: THEME_VALUES.includes(theme as (typeof THEME_VALUES)[number]) ? theme : null } };
    } catch (error) {
      return fail(error);
    }
  });

export const setMyTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => input)
  .handler(async ({ data, context }) => {
    const theme = str(bag(data).theme);
    if (!THEME_VALUES.includes(theme as (typeof THEME_VALUES)[number])) return { ok: false as const, error: "Choose a theme" };
    try {
      const { getSql } = await import("@/lib/db");
      await (await getSql()).query(
        `insert into user_preferences (user_id, theme) values ($1, $2)
         on conflict (user_id) do update set theme = excluded.theme, updated_at = now()`,
        [context.userId, theme],
      );
      return { ok: true as const, data: { theme } };
    } catch (error) {
      return fail(error);
    }
  });

