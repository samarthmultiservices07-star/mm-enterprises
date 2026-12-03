import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { listCards, payCard, saveCard, useCard } from "@/lib/mm/api";

export const Route = createFileRoute("/app/cards")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "cards");
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["cards"], queryFn: () => listCards(), enabled: open });
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [form, setForm] = useState({ ownerName: "", ownerMobile: "", bankName: "", last4: "", limit: "", billingDay: "1", dueDay: "15" });
  const [usage, setUsage] = useState({ cardId: "", amount: "" });
  const [bill, setBill] = useState({ cardId: "", amount: "" });
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  if (!open) return <p className="text-sm">The owner has not opened credit cards for your sign-in.</p>;
  const rows = list.data?.ok ? list.data.data : [];
  const used = rows.reduce((total, row) => total + Number(row.used || 0), 0);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[25px] font-semibold tracking-tight">Credit cards</h1>
        <p className="mt-1 text-xs text-muted">One owner can have many cards. Billing day and due day are separate. A bill payment settles the liability. It is not an expense.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card><p className="text-xs text-muted">Cards</p><p className="text-2xl">{rows.length}</p></Card>
        <Card><p className="text-xs text-muted">Still to pay</p><p className="text-2xl">{format(used.toFixed(2))}</p></Card>
      </div>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await saveCard({ data: form });
          if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["cards"] }); }
        }}>
          <Field label="Card owner"><TextInput value={form.ownerName} onChange={(event) => setForm({ ...form, ownerName: event.target.value })} required /></Field>
          <Field label="Mobile"><TextInput value={form.ownerMobile} onChange={(event) => setForm({ ...form, ownerMobile: event.target.value })} /></Field>
          <Field label="Bank"><TextInput value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })} required /></Field>
          <Field label="Last 4 digits"><TextInput value={form.last4} onChange={(event) => setForm({ ...form, last4: event.target.value })} required /></Field>
          <Field label="Limit"><TextInput inputMode="decimal" value={form.limit} onChange={(event) => setForm({ ...form, limit: event.target.value })} required /></Field>
          <Field label="Billing day"><TextInput inputMode="numeric" value={form.billingDay} onChange={(event) => setForm({ ...form, billingDay: event.target.value })} required /></Field>
          <Field label="Due day"><TextInput inputMode="numeric" value={form.dueDay} onChange={(event) => setForm({ ...form, dueDay: event.target.value })} required /></Field>
          <div className="flex items-end"><Button type="submit">Add card</Button></div>
        </form>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            const result = await useCard({ data: { ...usage, date, idempotencyKey: newKey() } });
            if (!result.ok) setError(result.error); else { setError(""); setUsage({ ...usage, amount: "" }); await client.invalidateQueries({ queryKey: ["cards"] }); }
          }}>
            <Field label="Card usage"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={usage.cardId} onChange={(event) => setUsage({ ...usage, cardId: event.target.value })} required><option value="">Choose a card</option>{rows.map((row) => <option key={row.id} value={row.id}>{row.ownerName} · {row.bankName} · {row.last4}</option>)}</select></Field>
            <Field label="Amount"><TextInput inputMode="decimal" value={usage.amount} onChange={(event) => setUsage({ ...usage, amount: event.target.value })} required /></Field>
            <Button type="submit">Record usage</Button>
          </form>
        </Card>
        <Card>
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            const result = await payCard({ data: { ...bill, method: "CASH", date, idempotencyKey: newKey() } });
            if (!result.ok) setError(result.error); else { setError(""); setBill({ ...bill, amount: "" }); await client.invalidateQueries({ queryKey: ["cards"] }); await client.invalidateQueries({ queryKey: ["dash"] }); }
          }}>
            <Field label="Bill payment"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={bill.cardId} onChange={(event) => setBill({ ...bill, cardId: event.target.value })} required><option value="">Choose a card</option>{rows.map((row) => <option key={row.id} value={row.id}>{row.ownerName} · due {row.nextDue}</option>)}</select></Field>
            <Field label="Amount from cash"><TextInput inputMode="decimal" value={bill.amount} onChange={(event) => setBill({ ...bill, amount: event.target.value })} required /></Field>
            <Button type="submit">Pay bill</Button>
          </form>
        </Card>
      </div>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 py-3">
              <div><p>{row.ownerName} · {row.bankName} · {row.last4}</p><p className="text-xs text-muted">Bill day {row.billingDay} · due {row.nextDue}</p></div>
              <div className="text-right"><p>{format(row.used)} used</p><p className="text-xs text-muted">{format(row.available)} left of {format(row.limit)}</p></div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
