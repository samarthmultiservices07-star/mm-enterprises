import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Card, Field, Notice, TextInput, format } from "@/components/kit";
import { listCustomers, saveCustomer } from "@/lib/mm/api";

export const Route = createFileRoute("/app/customers")({
  validateSearch: (search: Record<string, unknown>): { view: "all" | "regular" | "business" | "credit" | "outstanding" } => ({
    view: search.view === "regular" || search.view === "business" || search.view === "credit" || search.view === "outstanding" ? search.view : "all",
  }),
  component: Page,
});

function Page() {
  const { view } = Route.useSearch();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", mobile: "", kind: "REGULAR", creditLimit: "", dueDays: "30" });
  const [error, setError] = useState("");
  const list = useQuery({ queryKey: ["customers", search, view], queryFn: () => listCustomers({ data: { search, view } }) });
  const rows = list.data?.ok ? list.data.data : [];
  const count = (kind: string) => rows.filter((row) => row.kind === kind).length;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[25px] font-semibold tracking-tight">Customers</h1>
        <p className="mt-1 text-xs text-muted">Credit customers have a limit. Outstanding means money still due, from a credit customer or a regular one.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card><p className="text-xs text-muted">Showing</p><p className="text-2xl">{rows.length}</p></Card>
        <Card><p className="text-xs text-muted">Regular</p><p className="text-2xl">{view === "all" ? count("REGULAR") : "—"}</p></Card>
        <Card><p className="text-xs text-muted">Business</p><p className="text-2xl">{view === "all" ? count("BUSINESS") : "—"}</p></Card>
        <Card><p className="text-xs text-muted">Credit</p><p className="text-2xl">{view === "all" ? count("CREDIT") : "—"}</p></Card>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {(["all", "regular", "business", "credit", "outstanding"] as const).map((item) => (
          <a key={item} href={`/app/customers?view=${item}`} className={`rounded-full border px-3 py-1 ${view === item ? "border-pine bg-pine text-on-primary" : "border-line"}`}>{item === "outstanding" ? "Outstanding" : item[0].toUpperCase() + item.slice(1)}</a>
        ))}
      </div>
      <Card>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await saveCustomer({ data: form });
          if (!result.ok) setError(result.error);
          else { setError(""); setForm({ name: "", mobile: "", kind: "REGULAR", creditLimit: "", dueDays: "30" }); await client.invalidateQueries({ queryKey: ["customers"] }); }
        }}>
          <Field label="Name"><TextInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
          <Field label="Mobile"><TextInput value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} required /></Field>
          <Field label="Type"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="REGULAR">Regular</option><option value="BUSINESS">Business</option><option value="CREDIT">Credit</option></select></Field>
          {form.kind === "CREDIT" ? <Field label="Credit limit" hint="Blank uses the business default, ₹50,000 until you change it"><TextInput inputMode="decimal" value={form.creditLimit} onChange={(event) => setForm({ ...form, creditLimit: event.target.value })} /></Field> : null}
          <div className="flex items-end"><Button type="submit">Add customer</Button></div>
        </form>
        {error ? <Notice>{error}</Notice> : null}
      </Card>
      <Field label="Search"><TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or mobile" /></Field>
      <Card>
        <div className="overflow-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead><tr className="text-[10px] uppercase tracking-wide text-muted"><th className="py-2">Name</th><th>Mobile</th><th>Type</th><th>Limit</th><th>Available</th><th>Outstanding</th><th>Txns</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-line">
                  <td className="py-3 font-medium">{row.name}</td>
                  <td>{row.mobile}</td>
                  <td>{row.kind}</td>
                  <td>{row.kind === "CREDIT" ? format(row.creditLimit) : "—"}</td>
                  <td>{row.kind === "CREDIT" ? format(row.creditAvailable) : "—"}</td>
                  <td>{format(row.outstanding)}</td>
                  <td>{row.txns}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
