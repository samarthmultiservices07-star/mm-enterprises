import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { createExpense, listExpenses } from "@/lib/mm/api";

export const Route = createFileRoute("/app/expenses")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "expenses");
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["expenses"], queryFn: () => listExpenses(), enabled: open });
  const [error, setError] = useState("");
  const [form, setForm] = useState({ category: "OFFICE", amount: "", narration: "", method: "CASH" });
  const [date, setDate] = useState("");
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  if (!open) return <p className="text-sm">The owner has not opened expenses for your sign-in.</p>;
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Expenses</h1>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createExpense({ data: { ...form, date, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["expenses"] }); }
        }}>
          <Field label="Category"><TextInput value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required /></Field>
          <Field label="Amount"><TextInput inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
          <Field label="Note"><TextInput value={form.narration} onChange={(event) => setForm({ ...form, narration: event.target.value })} /></Field>
          <div className="flex items-end"><Button type="submit">Post expense</Button></div>
        </form>
      </Card>
      <Card><ul className="divide-y divide-line text-sm">{list.data?.ok ? list.data.data.map((row) => <li key={row.id} className="py-2">{row.expense_date} · {row.category} · {format(row.amount)}</li>) : null}</ul></Card>
    </div>
  );
}
