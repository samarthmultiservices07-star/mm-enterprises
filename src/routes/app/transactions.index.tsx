import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { newKey, useBooksQuery } from "@/components/books";
import { Field, Notice, TextInput, format } from "@/components/kit";
import { ChannelFields } from "@/components/source-fields";
import { createTransaction, listSources, listTransactions } from "@/lib/mm/api";
import { SERVICE_TYPES, serviceLabel } from "@/lib/mm/services";

export const Route = createFileRoute("/app/transactions/")({
  validateSearch: (search: Record<string, unknown>): { type: "all" | "transfer" | "withdrawal" | "cardcash" | "aeps" | "received" } => ({
    type: search.type === "withdrawal" || search.type === "cardcash" || search.type === "aeps" || search.type === "received" || search.type === "transfer" ? search.type : "all",
  }),
  component: Page,
});

function Page() {
  const { type } = Route.useSearch();
  const books = useBooksQuery();
  const rateDefault = books.data?.ok ? books.data.data.business?.commissionRate ?? "1" : "1";
  const client = useQueryClient();
  const serviceType = type === "withdrawal" ? "PAYMENT_WITHDRAWAL" : type === "transfer" ? "PAYMENT_TRANSFER" : type === "cardcash" ? "CREDIT_CARD_CASH" : type === "aeps" ? "AEPS_WITHDRAWAL" : type === "received" ? "MONEY_RECEIVED" : "";
  const list = useQuery({ queryKey: ["txns", type], queryFn: () => listTransactions({ data: { serviceType } }) });
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => listSources() });
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [form, setForm] = useState({ serviceType: serviceType || "PAYMENT_TRANSFER", workflowType: "CUSTOMER_FIRST", customerName: "", customerMobile: "", principal: "", commissionRate: "", collect: "", sentChannel: "CASH" as "CASH" | "ONLINE", sentBank: "", payChannel: "CASH" as "CASH" | "ONLINE", payBank: "" });
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  useEffect(() => { setForm((prev) => ({ ...prev, serviceType: serviceType || prev.serviceType })); }, [serviceType]);
  const sourceData = sources.data?.ok ? sources.data.data : undefined;
  const principal = Number(form.principal || 0);
  const rate = Number(form.commissionRate || rateDefault || 0);
  const commission = principal * rate / 100;
  const title = type === "withdrawal" ? "Withdrawals" : type === "transfer" ? "Money Transfer" : type === "cardcash" ? "Credit Card Cash" : type === "aeps" ? "AEPS Withdrawal" : type === "received" ? "Money Received" : "Transactions";
  const rows = (list.data?.ok ? list.data.data.rows : []).filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (row.customerName ?? "").toLowerCase().includes(q) || row.id.toLowerCase().includes(q) || (row.customerMobile ?? "").includes(q);
  });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-xs text-muted">The transfer amount is not our earning. Our charge is. A failed entry does not move cash.</p>
        </div>
        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg bg-pine px-3 py-2 text-sm font-semibold text-on-primary" onClick={() => setOpen(true)}><Plus size={16} /> Create</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {([["all", "All"], ["transfer", "Money Transfer"], ["cardcash", "Credit Card Cash"], ["aeps", "AEPS"], ["received", "Money Received"], ["withdrawal", "Withdrawal"]] as const).map(([value, label]) => (
          <Link key={value} to="/app/transactions" search={{ type: value }} className={`rounded-full border px-3 py-1 ${type === value ? "border-pine bg-pine text-on-primary" : "border-line"}`}>{label}</Link>
        ))}
      </div>
      <section className="rounded-[13px] border border-line bg-card p-4">
        <div className="mb-3 flex items-center gap-2 text-muted">
          <Search size={16} />
          <input className="w-full max-w-sm rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink" placeholder="Search customer or transaction ID" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2">Transaction</th><th>Customer</th><th>Type</th><th>Money in</th><th>Money out</th><th>Amount</th><th>Our charge</th><th>Status</th><th>Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-line">
                  <td className="px-3 py-3 font-semibold"><Link to="/app/transactions/$id" params={{ id: row.id }}>{row.id.slice(0, 8)}</Link></td>
                  <td>{row.customerName}</td>
                  <td>{serviceLabel(row.serviceType)}</td>
                  <td>{row.addedTo ?? "—"}</td>
                  <td>{row.sentFrom ?? "—"}</td>
                  <td>{format(row.principal)}</td>
                  <td>{format(row.commission)}</td>
                  <td><span className="rounded-full border border-line px-2 py-1 text-[10px]">{row.status.replaceAll("_", " ")}</span></td>
                  <td>{row.date}</td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td className="px-3 py-6 text-muted" colSpan={9}>No transactions yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      {open ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-overlay p-4" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <form className="max-h-[90vh] w-full max-w-md overflow-auto rounded-2xl border border-line bg-card p-5" onSubmit={async (event) => {
            event.preventDefault();
            const outgoing = form.serviceType !== "MONEY_RECEIVED";
            const leg = (channel: "CASH" | "ONLINE", bank: string) => {
              if (channel === "ONLINE" && !bank) return null;
              const method = channel === "CASH" ? "CASH" : bank === "UPI" ? "UPI" : "BANK";
              return { method, bankAccountId: method === "BANK" ? bank : "" };
            };
            const sent = leg(form.sentChannel, form.sentBank);
            const paid = leg(form.payChannel, form.payBank);
            if (outgoing && !sent) { setError("Choose where the money goes out from: cash or a bank."); return; }
            if (!outgoing && form.collect && !paid) { setError("Choose where the money came in."); return; }
            if (form.collect && !paid) { setError("Choose where the money came in: cash or a bank."); return; }
            const paidEnough = Number(form.collect || 0) >= principal && principal > 0;
            const workflowType = outgoing && form.workflowType === "CUSTOMER_FIRST" && !paidEnough ? "BUSINESS_FIRST" : form.workflowType;
            const result = await createTransaction({ data: {
              serviceType: form.serviceType, workflowType, customerName: form.customerName, customerMobile: form.customerMobile,
              principal: form.principal, commissionRate: form.commissionRate, date, idempotencyKey: newKey(),
              payout: outgoing && sent ? { amount: form.principal, method: sent.method, bankAccountId: sent.bankAccountId } : null,
              collection: form.collect && paid ? { amount: form.collect, method: paid.method, bankAccountId: paid.bankAccountId } : null,
            } });
            if (!result.ok) setError(result.error);
            else {
              setError("");
              setOpen(false);
              setForm({ ...form, customerName: "", customerMobile: "", principal: "", collect: "" });
              await client.invalidateQueries({ queryKey: ["txns"] });
              await client.invalidateQueries({ queryKey: ["dash"] });
              await client.invalidateQueries({ queryKey: ["sources"] });
            }
          }}>
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{title === "Transactions" ? "New transaction" : title}</h2><button type="button" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
            <Field label="Work"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.serviceType} onChange={(event) => setForm({ ...form, serviceType: event.target.value })}>{SERVICE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
            <Field label="Who pays first"><select className="min-h-11 w-full rounded-lg border border-line bg-card px-3" value={form.workflowType} onChange={(event) => setForm({ ...form, workflowType: event.target.value })}><option value="CUSTOMER_FIRST">Customer pays us first</option><option value="BUSINESS_FIRST">We send the money first</option></select></Field>
            <Field label="Customer name"><TextInput value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} required /></Field>
            <Field label="Mobile"><TextInput value={form.customerMobile} onChange={(event) => setForm({ ...form, customerMobile: event.target.value })} required /></Field>
            <Field label="Transfer amount (₹)"><TextInput inputMode="decimal" value={form.principal} onChange={(event) => setForm({ ...form, principal: event.target.value })} required /></Field>
            <Field label="Our charge (%)"><TextInput inputMode="decimal" value={form.commissionRate} placeholder={String(rateDefault)} onChange={(event) => setForm({ ...form, commissionRate: event.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-paper-2 p-3 text-xs"><span className="text-muted">Our charge</span><b>{format(commission.toFixed(2))}</b><span className="text-muted">Customer pays</span><b>{format((principal + commission).toFixed(2))}</b></div>
            <Field label="Money coming in now" hint="What the customer gave us. Leave blank if they have not paid yet."><TextInput inputMode="decimal" value={form.collect} onChange={(event) => setForm({ ...form, collect: event.target.value })} /></Field>
            {form.collect ? <ChannelFields label="Money coming in to" hint="Cash, or the bank this payment came into." mode="in" amount={Number(form.collect)} channel={form.payChannel} bankId={form.payBank} sources={sourceData} onChannel={(value) => setForm({ ...form, payChannel: value, payBank: value === "CASH" ? "" : form.payBank })} onBank={(value) => setForm({ ...form, payBank: value })} /> : null}
            {form.serviceType === "MONEY_RECEIVED" ? null : <ChannelFields label="Money going out from" hint="This amount leaves cash or this bank. Example: ₹10,000 for Sandeep Gaikwad goes out from ICICI." mode="out" amount={principal} channel={form.sentChannel} bankId={form.sentBank} sources={sourceData} onChannel={(value) => setForm({ ...form, sentChannel: value, sentBank: value === "CASH" ? "" : form.sentBank })} onBank={(value) => setForm({ ...form, sentBank: value })} />}
            {error ? <Notice>{error}</Notice> : null}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" className="rounded-lg bg-pine px-3 py-2 text-sm font-semibold text-on-primary">Save</button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
