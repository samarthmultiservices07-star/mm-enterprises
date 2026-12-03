import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { createExpense, createIncome, listExpenses, listIncome } from "@/lib/mm/api";
import { INCOME_CATEGORIES } from "@/lib/mm/services";

export const Route = createFileRoute("/app/expenses")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "expenses");
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["expenses"], queryFn: () => listExpenses(), enabled: open });
  const income = useQuery({ queryKey: ["income"], queryFn: () => listIncome(), enabled: open });
  const [error, setError] = useState("");
  const [form, setForm] = useState({ category: "Rent", amount: "", narration: "", method: "CASH" });
  const [other, setOther] = useState({ category: "Miscellaneous", amount: "", narration: "" });
  const [date, setDate] = useState("");
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  if (!open) return <p className="text-sm">The owner has not opened expenses for your sign-in.</p>;
  return (
    <div className="space-y-5">
      <div><h1 className="text-[25px] font-semibold tracking-tight">Income and expenses</h1><p className="mt-1 text-xs text-muted">Commission is already income. Do not enter it again here. Salary is its own category.</p></div>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createExpense({ data: { ...form, date, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["expenses"] }); }
        }}>
          <Field label="Category"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option>Rent</option><option>Electricity</option><option>Internet</option><option>Employee Salary</option><option>Office Expenses</option><option>Transportation</option><option>Other Expenses</option></select></Field>
          <Field label="Amount"><TextInput inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
          <Field label="Note"><TextInput value={form.narration} onChange={(event) => setForm({ ...form, narration: event.target.value })} /></Field>
          <div className="flex items-end"><Button type="submit">Post expense</Button></div>
        </form>
      </Card>
      <Card><ul className="divide-y divide-line text-sm">{list.data?.ok ? list.data.data.map((row) => <li key={row.id} className="py-2">{row.expense_date} · {row.category} · {format(row.amount)}</li>) : null}</ul></Card>
      <Card>
        <h2 className="font-medium">Other income</h2>
        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createIncome({ data: { ...other, method: "CASH", date, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["income"] }); }
        }}>
          <Field label="Category"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={other.category} onChange={(event) => setOther({ ...other, category: event.target.value })}>{INCOME_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field label="Amount"><TextInput inputMode="decimal" value={other.amount} onChange={(event) => setOther({ ...other, amount: event.target.value })} required /></Field>
          <div className="flex items-end"><Button type="submit">Post income</Button></div>
        </form>
        <ul className="mt-3 divide-y divide-line text-sm">{income.data?.ok ? income.data.data.map((row) => <li key={row.id} className="py-2">{row.income_date} · {row.category} · {format(row.amount)}</li>) : null}</ul>
      </Card>
    </div>
  );
}
