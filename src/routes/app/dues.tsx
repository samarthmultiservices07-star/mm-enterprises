import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { newKey } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { createDue, listDues, settleDue } from "@/lib/mm/api";

export const Route = createFileRoute("/app/dues")({ component: Page });

function Page() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["dues"], queryFn: () => listDues() });
  const [error, setError] = useState("");
  const [form, setForm] = useState({ kind: "RECEIVABLE", personName: "", amount: "", narration: "" });
  const [date, setDate] = useState("");
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Money due</h1>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createDue({ data: { ...form, method: "CASH", date, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["dues"] }); }
        }}>
          <Field label="Type"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="RECEIVABLE">They owe us</option><option value="PAYABLE">We owe them</option><option value="CUSTOMER_DEPOSIT">Customer deposit</option></select></Field>
          <Field label="Name"><TextInput value={form.personName} onChange={(event) => setForm({ ...form, personName: event.target.value })} required /></Field>
          <Field label="Amount"><TextInput inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
          <div className="flex items-end"><Button type="submit">Record</Button></div>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {list.data?.ok ? list.data.data.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>{row.personName} · {row.kind} · {format(row.outstanding)} open</span>
              {row.status !== "SETTLED" ? <Button type="button" variant="quiet" onClick={async () => { const result = await settleDue({ data: { id: row.id, amount: row.outstanding, method: "CASH", date, idempotencyKey: newKey() } }); if (!result.ok) setError(result.error); else await client.invalidateQueries({ queryKey: ["dues"] }); }}>Settle in cash</Button> : null}
            </li>
          )) : null}
        </ul>
      </Card>
    </div>
  );
}
