import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { ThemeSwitch } from "@/components/theme";
import { UserButton } from "@/lib/auth/gates";
import { acceptInvite, createBusiness, getContext } from "@/lib/mm/api";
import { GRANTABLE_MODULES, moduleForPath, type ModuleId } from "@/lib/mm/modules";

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

const ownerOnly = [["/app/team", "Team"]] as const;

export function Shell({ role, modules, name, children }: { role: "OWNER" | "EMPLOYEE"; modules: ModuleId[]; name: string; children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const granted = role === "OWNER" ? GRANTABLE_MODULES : GRANTABLE_MODULES.filter((item) => modules.includes(item.id));
  const nav = [...granted.map((item) => [item.href, item.label] as const), ...(role === "OWNER" ? ownerOnly : []), ["/app/settings", "Settings"] as const];
  const links = (
    <nav className="mt-4 space-y-1">
      {nav.map(([href, label]) => {
        const active = href === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(href);
        return <Link key={href} to={href} onClick={() => setOpen(false)} className={`block rounded-xl px-3 py-2 text-sm ${active ? "bg-mist text-pine" : "text-muted hover:bg-paper"}`}>{label}</Link>;
      })}
    </nav>
  );
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="hidden border-r border-line bg-card md:flex md:flex-col md:justify-between md:px-4 md:py-5">
        <div>
          <img src="/logo.png" alt="" className="h-12 w-12 rounded-full object-cover" />
          <p className="px-2 pt-2 text-xs text-muted">{name}</p>
          {links}
        </div>
        <div className="space-y-3">
          <ThemeSwitch labeled />
          <UserButton />
        </div>
      </aside>
      <div>
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            <button type="button" className="grid h-11 w-11 place-items-center rounded-xl border border-line md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <img src="/logo.png" alt="MM Enterprises" className="h-9 w-9 rounded-full object-cover md:hidden" />
            <p className="hidden text-sm text-muted md:block">Payment made simple</p>
          </div>
          <div className="flex items-center gap-3">
            <ThemeSwitch />
            <div className="md:hidden"><UserButton /></div>
          </div>
        </header>
        {open ? <div className="fixed inset-0 z-20 bg-overlay md:hidden" onClick={() => setOpen(false)}><div className="flex h-full w-72 flex-col bg-card p-4" onClick={(event) => event.stopPropagation()}><button type="button" className="grid h-11 w-11 place-items-center" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>{links}<div className="mt-auto pt-4"><ThemeSwitch labeled /></div></div></div> : null}
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">{children}</div>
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
