import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { newKey } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { SourceFields } from "@/components/source-fields";
import { createDue, listDues, listSources, settleDue } from "@/lib/mm/api";

export const Route = createFileRoute("/app/dues")({ component: Page });

function Page() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["dues"], queryFn: () => listDues() });
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => listSources() });
  const sourceData = sources.data?.ok ? sources.data.data : undefined;
  const [error, setError] = useState("");
  const [pay, setPay] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ kind: "RECEIVABLE", partyKind: "INDIVIDUAL", personName: "", contact: "", mobile: "", amount: "", collector: "", narration: "", method: "CASH", bank: "" });
  const [date, setDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    setDate(today);
    setDueDate(today);
  }, []);
  const rows = list.data?.ok ? list.data.data : [];
  const sum = (kind: string, field: "outstanding" | "original") => rows.filter((row) => row.kind === kind && row.status !== "REVERSED").reduce((total, row) => total + Number(row[field] || 0), 0);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[25px] font-semibold tracking-tight">Udhaari</h1>
        <p className="mt-1 text-xs text-muted">One party can have many entries. A part payment reduces the balance. Cash or bank is updated only when you post the collection.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card><p className="text-xs text-muted">Money to receive</p><p className="text-2xl">{format(sum("RECEIVABLE", "outstanding").toFixed(2))}</p></Card>
        <Card><p className="text-xs text-muted">Money to pay</p><p className="text-2xl">{format(sum("PAYABLE", "outstanding").toFixed(2))}</p></Card>
      </div>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createDue({ data: { ...form, bankAccountId: form.bank, date, dueDate, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error);
          else { setError(""); setForm({ ...form, personName: "", contact: "", mobile: "", amount: "", collector: "", narration: "" }); await client.invalidateQueries({ queryKey: ["dues"] }); }
        }}>
          <Field label="Which way"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="RECEIVABLE">Money to receive — they will pay us</option><option value="PAYABLE">Money to pay — we will pay them</option></select></Field>
          <Field label="Party"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.partyKind} onChange={(event) => setForm({ ...form, partyKind: event.target.value })}><option value="INDIVIDUAL">Individual</option><option value="BUSINESS">Business</option></select></Field>
          <Field label="Party name"><TextInput value={form.personName} onChange={(event) => setForm({ ...form, personName: event.target.value })} required /></Field>
          <Field label="Contact person"><TextInput value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} /></Field>
          <Field label="Mobile"><TextInput value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} /></Field>
          <Field label="Amount"><TextInput inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field>
          <Field label="Date"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
          <Field label="Due date"><TextInput type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
          <Field label="Who will collect"><TextInput value={form.collector} onChange={(event) => setForm({ ...form, collector: event.target.value })} /></Field>
          <Field label="Notes"><TextInput value={form.narration} onChange={(event) => setForm({ ...form, narration: event.target.value })} /></Field>
          <div className="sm:col-span-2"><SourceFields label="Cash or bank" method={form.method} bankId={form.bank} sources={sourceData} onMethod={(value) => setForm({ ...form, method: value })} onBank={(value) => setForm({ ...form, bank: value })} /></div>
          <div><Button type="submit">Add udhaari</Button></div>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p>{row.personName} · {row.kind === "RECEIVABLE" ? "Money to receive" : row.kind === "PAYABLE" ? "Money to pay" : row.kind}</p>
                <p className="text-xs text-muted">{format(row.outstanding)} open of {format(row.original)}{row.collector ? ` · ${row.collector}` : ""}{row.dueDate ? ` · due ${row.dueDate}` : ""} · {row.status}</p>
              </div>
              {row.status !== "SETTLED" && row.status !== "REVERSED" ? (
                <form className="flex items-center gap-2" onSubmit={async (event) => {
                  event.preventDefault();
                  const result = await settleDue({ data: { id: row.id, amount: pay[row.id] || row.outstanding, method: "CASH", date, idempotencyKey: newKey() } });
                  if (!result.ok) setError(result.error); else await client.invalidateQueries({ queryKey: ["dues"] });
                }}>
                  <TextInput className="w-28" inputMode="decimal" value={pay[row.id] ?? ""} placeholder={row.outstanding} onChange={(event) => setPay({ ...pay, [row.id]: event.target.value })} />
                  <Button type="submit" variant="quiet">Take payment</Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
