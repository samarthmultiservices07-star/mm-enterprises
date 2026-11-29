import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { newKey } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { SourceFields } from "@/components/source-fields";
import { createTransaction, listSources, listTransactions } from "@/lib/mm/api";

export const Route = createFileRoute("/app/transactions/")({ component: Page });

function Page() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["txns"], queryFn: () => listTransactions() });
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => listSources() });
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [form, setForm] = useState({ serviceType: "PAYMENT_TRANSFER", workflowType: "CUSTOMER_FIRST", customerName: "", customerMobile: "", principal: "", commissionRate: "", collect: "", method: "CASH", bank: "" });
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  const sourceData = sources.data?.ok ? sources.data.data : undefined;
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl">Transactions</h1>
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await createTransaction({ data: {
            ...form, date, idempotencyKey: newKey(),
            collection: form.collect ? { amount: form.collect, method: form.method, bankAccountId: form.bank } : null,
          } });
          if (!result.ok) setError(result.error);
          else { setError(""); setForm({ ...form, customerName: "", customerMobile: "", principal: "", collect: "" }); await client.invalidateQueries({ queryKey: ["txns"] }); await client.invalidateQueries({ queryKey: ["dash"] }); }
        }}>
          <Field label="Service"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.serviceType} onChange={(event) => setForm({ ...form, serviceType: event.target.value })}><option value="PAYMENT_TRANSFER">Transfer</option><option value="PAYMENT_WITHDRAWAL">Withdrawal</option></select></Field>
          <Field label="Order"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.workflowType} onChange={(event) => setForm({ ...form, workflowType: event.target.value })}><option value="CUSTOMER_FIRST">Customer first</option><option value="BUSINESS_FIRST">Business first</option></select></Field>
          <Field label="Customer"><TextInput value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} required /></Field>
          <Field label="Mobile"><TextInput value={form.customerMobile} onChange={(event) => setForm({ ...form, customerMobile: event.target.value })} required /></Field>
          <Field label="Principal"><TextInput inputMode="decimal" value={form.principal} onChange={(event) => setForm({ ...form, principal: event.target.value })} required /></Field>
          <Field label="Commission %" hint="Blank uses the business default"><TextInput inputMode="decimal" value={form.commissionRate} onChange={(event) => setForm({ ...form, commissionRate: event.target.value })} /></Field>
          <Field label="Collect now" hint="Customer total is principal plus commission"><TextInput inputMode="decimal" value={form.collect} onChange={(event) => setForm({ ...form, collect: event.target.value })} /></Field>
          <div className="sm:col-span-2"><SourceFields label="Collection account" method={form.method} bankId={form.bank} sources={sourceData} onMethod={(value) => setForm({ ...form, method: value })} onBank={(value) => setForm({ ...form, bank: value })} /></div>
          {error ? <div className="sm:col-span-2"><Notice>{error}</Notice></div> : null}
          <div className="sm:col-span-2"><Button type="submit">Record</Button></div>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {list.data?.ok ? list.data.data.rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 py-3">
              <Link to="/app/transactions/$id" params={{ id: row.id }} className="text-pine">{row.customerName} · {row.date}</Link>
              <span>{format(String(row.customerTotal))} · {row.status.replaceAll("_", " ")}</span>
            </li>
          )) : <li className="py-2 text-muted">No transactions yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
