import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarCheck, ChartNoAxesColumn, Landmark, LayoutDashboard, Leaf, Menu, Moon, Receipt, Settings, ShieldCheck, Sun, UserRound, Users, Wallet, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { useTheme } from "@/components/theme";
import { UserButton } from "@/lib/auth/gates";
import { acceptInvite, createBusiness, getContext } from "@/lib/mm/api";
import { moduleForPath, type ModuleId } from "@/lib/mm/modules";

export function useBooksQuery() {
  return useQuery({ queryKey: ["mm-context"], queryFn: () => getContext() });
}

export function allows(business: { role: "OWNER" | "EMPLOYEE"; modules?: ModuleId[] } | null | undefined, id: ModuleId) {
  if (!business) return false;
  if (business.role === "OWNER") return true;
  return (business.modules ?? []).includes(id);
}

export function newKey() {
  return crypto.randomUUID();
}

type NavItem = {
  href: "/app" | "/app/transactions" | "/app/customers" | "/app/dues" | "/app/accounts" | "/app/expenses" | "/app/reports" | "/app/team" | "/app/closing" | "/app/audit" | "/app/settings";
  label: string;
  icon: typeof LayoutDashboard;
  module?: ModuleId | "owner" | "settings";
  type?: "all" | "transfer" | "withdrawal";
};

const NAV: NavItem[] = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard, module: "desk" },
  { href: "/app/transactions", label: "Transactions", icon: ArrowLeftRight, module: "transactions", type: "all" },
  { href: "/app/transactions", label: "Payment Transfer", icon: ArrowDownLeft, module: "transactions", type: "transfer" },
  { href: "/app/transactions", label: "Withdrawals", icon: ArrowUpRight, module: "transactions", type: "withdrawal" },
  { href: "/app/customers", label: "Customers", icon: Users, module: "customers" },
  { href: "/app/dues", label: "Money Due", icon: Wallet, module: "dues" },
  { href: "/app/accounts", label: "Fund Transfers", icon: Activity, module: "accounts" },
  { href: "/app/accounts", label: "Accounts", icon: Landmark, module: "accounts" },
  { href: "/app/expenses", label: "Expenses", icon: Receipt, module: "expenses" },
  { href: "/app/reports", label: "Reports", icon: ChartNoAxesColumn, module: "reports" },
  { href: "/app/team", label: "Employees", icon: UserRound, module: "owner" },
  { href: "/app/closing", label: "Daily Closing", icon: CalendarCheck, module: "closing" },
  { href: "/app/audit", label: "Audit", icon: ShieldCheck, module: "audit" },
  { href: "/app/settings", label: "Settings", icon: Settings, module: "settings" },
];

function crumb(pathname: string, type: string) {
  if (pathname.startsWith("/app/transactions")) {
    if (type === "withdrawal") return "Withdrawals";
    if (type === "transfer") return "Payment Transfer";
    return "Transactions";
  }
  return NAV.find((item) => item.href !== "/app/transactions" && (item.href === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(item.href)))?.label ?? "MM Enterprises";
}

export function Shell({ role, modules, name, children }: { role: "OWNER" | "EMPLOYEE"; modules: ModuleId[]; name: string; children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchType = useRouterState({ select: (state) => String((state.location.search as { type?: string }).type ?? "all") });
  const [open, setOpen] = useState(false);
  const { theme, choose } = useTheme();
  const cycle = () => choose(theme === "light" ? "dark" : theme === "dark" ? "dark-green" : "light");
  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Leaf;
  const visible = NAV.filter((item) => {
    if (item.module === "owner") return role === "OWNER";
    if (item.module === "settings" || !item.module) return true;
    return role === "OWNER" || modules.includes(item.module);
  });
  const links = (
    <nav>
      <p className="px-2 pb-1 pt-3 text-[10px] font-bold tracking-[0.14em] text-muted">WORKSPACE</p>
      {visible.map((item) => {
        const active = item.href === "/app"
          ? pathname === "/app" || pathname === "/app/"
          : item.href === "/app/transactions"
            ? pathname.startsWith("/app/transactions") && (item.type === "all" ? searchType !== "transfer" && searchType !== "withdrawal" : searchType === item.type)
            : item.label !== "Fund Transfers" && pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.label}
            to={item.href}
            search={item.href === "/app/transactions" ? { type: item.type ?? "all" } : undefined}
            onClick={() => setOpen(false)}
            className={`mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-sm ${active ? "bg-pine font-semibold text-on-primary" : "text-muted hover:bg-paper-2 hover:text-ink"}`}
          >
            <Icon size={18} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
  return (
    <div className="min-h-screen bg-paper text-ink md:flex">
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-[260px] -translate-x-full flex-col border-r border-line bg-card px-3 py-4 transition md:static md:z-0 md:w-[230px] md:translate-x-0 ${open ? "translate-x-0" : ""}`}>
        <div className="flex items-center gap-2.5 px-1.5 pb-4">
          <img src="/logo.png" alt="" className="h-10 w-10 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold">MM Enterprises</p>
            <p className="text-[10px] text-muted">Payment made simple</p>
          </div>
          <button type="button" className="grid h-9 w-9 place-items-center md:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{links}</div>
        <div className="mt-3 border-t border-line pt-3">
          <div className="flex items-center gap-2 px-2 py-1">
            <div className="grid h-8 w-8 place-items-center rounded-full border border-line bg-paper-2 text-xs font-bold">{name.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{name}</p>
              <p className="text-[10px] text-muted">{role === "OWNER" ? "Owner account" : "Employee"}</p>
            </div>
          </div>
          <div className="px-1 pt-2"><UserButton /></div>
        </div>
      </aside>
      {open ? <button type="button" className="fixed inset-0 z-20 bg-overlay md:hidden" aria-label="Close menu" onClick={() => setOpen(false)} /> : null}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-line bg-card px-4 md:px-6">
          <div className="flex items-center gap-2">
            <button type="button" className="grid h-10 w-10 place-items-center rounded-lg border border-line md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-4 w-4" /></button>
            <p className="text-sm font-semibold">{crumb(pathname, searchType)}</p>
          </div>
          <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-2.5 py-2 text-sm" onClick={cycle} title="Theme">
            <ThemeIcon size={18} />
            <span className="hidden sm:inline">{theme === "dark-green" ? "Dark Green" : theme === "dark" ? "Dark" : "Light"}</span>
          </button>
        </header>
        <div className="mx-auto max-w-[1500px] px-4 py-5 md:px-6">{children}</div>
      </div>
    </div>
  );
}

export function ModuleGate({ role, modules, children }: { role: "OWNER" | "EMPLOYEE"; modules: ModuleId[]; children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const needed = moduleForPath(pathname);
  const open = role === "OWNER" || (needed !== "owner" && needed !== null && modules.includes(needed));
  if (needed && !open) return <p className="text-sm text-muted">The owner has not opened this module for your sign-in.</p>;
  return children;
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", address: "", openingCash: "", upiName: "", upiVpa: "", openingUpi: "", commissionRate: "1", code: "" });
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <p className="font-display text-lg">MM Enterprises</p>
      <h1 className="mt-4 font-display text-4xl">Set up the books</h1>
      <div className="mt-5 flex gap-2">
        <Button type="button" variant={mode === "create" ? "primary" : "ghost"} onClick={() => setMode("create")}>New business</Button>
        <Button type="button" variant={mode === "join" ? "primary" : "ghost"} onClick={() => setMode("join")}>I have an invite</Button>
      </div>
      <Card className="mt-5">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          setError("");
          try {
            const result = mode === "join" ? await acceptInvite({ data: { code: form.code } }) : await createBusiness({ data: { ...form, idempotencyKey: crypto.randomUUID() } });
            if (!result.ok) { setError(result.error); return; }
            onDone();
          } catch (error) {
            setError(error instanceof Error ? error.message : "Could not save. Try again.");
          } finally {
            setPending(false);
          }
        }}>
          {mode === "join" ? <Field label="Invite code"><TextInput value={form.code} onChange={set("code")} required className="uppercase" /></Field> : (
            <>
              <Field label="Business name"><TextInput value={form.name} onChange={set("name")} required /></Field>
              <Field label="Phone"><TextInput value={form.phone} onChange={set("phone")} /></Field>
              <Field label="Address"><TextInput value={form.address} onChange={set("address")} /></Field>
              <Field label="Opening cash" hint="Posted to the ledger. Leave blank for zero."><TextInput inputMode="decimal" value={form.openingCash} onChange={set("openingCash")} /></Field>
              <Field label="Default commission %"><TextInput inputMode="decimal" value={form.commissionRate} onChange={set("commissionRate")} /></Field>
            </>
          )}
          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : mode === "join" ? "Join" : "Create business"}</Button>
        </form>
      </Card>
    </main>
  );
}
