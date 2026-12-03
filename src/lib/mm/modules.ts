export const GRANTABLE_MODULES = [
  { id: "desk", label: "Desk", href: "/app" },
  { id: "transactions", label: "Transactions", href: "/app/transactions" },
  { id: "customers", label: "Customers", href: "/app/customers" },
  { id: "accounts", label: "Bank and cash", href: "/app/accounts" },
  { id: "cards", label: "Credit cards", href: "/app/cards" },
  { id: "commission", label: "Commission", href: "/app/commission" },
  { id: "dues", label: "Udhaari", href: "/app/dues" },
  { id: "expenses", label: "Income and expenses", href: "/app/expenses" },
  { id: "reports", label: "Reports", href: "/app/reports" },
  { id: "closing", label: "Day close", href: "/app/closing" },
  { id: "audit", label: "Audit", href: "/app/audit" },
] as const;

export type ModuleId = (typeof GRANTABLE_MODULES)[number]["id"];

const IDS = new Set<string>(GRANTABLE_MODULES.map((item) => item.id));

/** Older employees had no list. Keep the modules they could already open. */
const LEGACY: ModuleId[] = ["transactions", "customers", "dues"];

export function parseModules(value: string | null | undefined): ModuleId[] {
  const raw = (value ?? "").trim();
  if (raw === "-") return [];
  if (raw === "") return [...LEGACY];
  const seen = new Set<ModuleId>();
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (IDS.has(id)) seen.add(id as ModuleId);
  }
  return [...seen];
}

export function serializeModules(ids: readonly string[]): string {
  const seen = new Set<ModuleId>();
  for (const id of ids) {
    if (IDS.has(id)) seen.add(id as ModuleId);
  }
  return seen.size === 0 ? "-" : [...seen].join(",");
}

export function allModules(): ModuleId[] {
  return GRANTABLE_MODULES.map((item) => item.id);
}

export function moduleForPath(pathname: string): ModuleId | "owner" | null {
  if (pathname.startsWith("/app/team")) return "owner";
  if (pathname.startsWith("/app/transactions")) return "transactions";
  if (pathname.startsWith("/app/customers")) return "customers";
  if (pathname.startsWith("/app/accounts")) return "accounts";
  if (pathname.startsWith("/app/cards")) return "cards";
  if (pathname.startsWith("/app/commission")) return "commission";
  if (pathname.startsWith("/app/dues")) return "dues";
  if (pathname.startsWith("/app/expenses")) return "expenses";
  if (pathname.startsWith("/app/reports")) return "reports";
  if (pathname.startsWith("/app/closing")) return "closing";
  if (pathname.startsWith("/app/audit")) return "audit";
  if (pathname === "/app" || pathname === "/app/") return "desk";
  return null;
}
