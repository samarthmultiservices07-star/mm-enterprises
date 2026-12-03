import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, CreditCard, Landmark, Receipt, Users, Wallet } from "lucide-react";
import { useBooksQuery } from "@/components/books";
import { format } from "@/components/kit";
import { getDashboard, listTransactions } from "@/lib/mm/api";

export const Route = createFileRoute("/app/")({ component: Dashboard });

const periods = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["this_week", "This Week"],
  ["last_week", "Last Week"],
  ["this_month", "This Month"],
  ["last_month", "Last Month"],
  ["this_fy", "This Financial Year"],
  ["last_fy", "Previous Financial Year"],
] as const;

function Dashboard() {
  const books = useBooksQuery();
  const role = books.data?.ok ? books.data.data.business?.role : "EMPLOYEE";
  const [preset, setPreset] = useState<(typeof periods)[number][0]>("this_month");
  const query = useQuery({ queryKey: ["dash", preset], queryFn: () => getDashboard({ data: { preset } }) });
  const recent = useQuery({ queryKey: ["txns", "dash"], queryFn: () => listTransactions({ data: {} }) });
  const data = query.data?.ok ? query.data.data : null;
  const label = periods.find((item) => item[0] === preset)?.[1] ?? "This Month";
  const rows = recent.data?.ok ? recent.data.data.rows.slice(0, 4) : [];
  const methods = data?.methods ?? [];
  const methodTotal = methods.reduce((sum, row) => sum + Number(row.amount || 0), 0) || 1;
  const share = (name: string) => Math.round(((methods.find((row) => row.method === name)?.amount ?? 0) / methodTotal) * 100);
  const bank = share("BANK");
  const upi = share("UPI");
  const cash = Math.max(0, 100 - bank - upi);
  const daily = data?.daily ?? [];
  const peak = Math.max(1, ...daily.map((point) => Math.max(point.received, point.sent)));
  const cards = [
    ["Available Balance", data?.balances?.available ? format(data.balances.available) : "—", "Cash + Bank + UPI", Wallet],
    ["Cash in Drawer", data?.balances?.cash ? format(data.balances.cash) : "—", "Physical cash balance", Wallet],
    ["Total Bank Balance", data?.balances?.bank ? format(data.balances.bank) : "—", `${data?.banks.length ?? 0} bank accounts`, Landmark],
    ["UPI Balance", data?.balances?.upi ? format(data.balances.upi) : "—", "UPI payment source", ArrowLeftRight],
    ["Payments Received", data ? format(data.flows.inflows) : "—", label, ArrowDownLeft],
    ["Payments Sent", data ? format(data.flows.outflows) : "—", label, Wallet],
    ["Commission Earned", data ? format(data.flows.commission) : "—", label, Receipt],
    ["Expenses", data ? format(data.flows.expenses) : "—", "Business expenses", Receipt],
  ] as const;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-xs text-muted">{role === "OWNER" ? "Welcome back. Here is your business overview." : "Your desk for this period."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="rounded-lg border border-line bg-card px-3 py-2 text-sm" value={preset} onChange={(event) => setPreset(event.target.value as (typeof periods)[number][0])}>
            {periods.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <Link to="/app/transactions" search={{ type: "transfer" }} className="inline-flex items-center gap-1.5 rounded-lg bg-pine px-3 py-2 text-sm font-semibold text-on-primary">+ New Transaction</Link>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(([title, value, hint, Icon]) => (
          <article key={title} className="rounded-[13px] border border-line bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted"><span>{title}</span><Icon size={17} /></div>
            <p className="mt-3 truncate text-[22px] font-semibold tracking-tight">{value}</p>
            <p className="mt-2 text-[11px] text-muted">{hint}</p>
          </article>
        ))}
      </div>
      <section className="mt-3.5 rounded-[13px] border border-line bg-card p-4">
        <b className="text-sm">Daily control</b>
        <p className="mt-1 text-[11px] text-muted">Cash in the drawer and the balance in each bank. New bank accounts are added in Bank & Cash, not on a transaction.</p>
        <div className="mt-3 divide-y divide-line text-sm">
          <div className="flex justify-between py-2.5"><span className="text-muted">Cash</span><b>{data?.balances?.cash ? format(data.balances.cash) : "—"}</b></div>
          {(data?.banks ?? []).map((item) => (
            <div key={item.name} className="flex justify-between gap-3 py-2.5"><span className="text-muted">{item.name}</span><b>{format(item.balance)}</b></div>
          ))}
          <div className="flex justify-between py-2.5"><span className="text-muted">All banks</span><b>{data?.balances?.bank ? format(data.balances.bank) : "—"}</b></div>
        </div>
      </section>
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-[13px] border border-line bg-card p-4">
          <div className="flex items-center justify-between"><div><b className="text-sm">Transaction Activity</b><p className="mt-1 text-[11px] text-muted">Daily activity overview</p></div><span className="rounded-full border border-line px-2 py-1 text-[10px] text-muted">{label}</span></div>
          <div className="mt-4 flex h-52 items-end gap-2 border-b border-line pb-6">
            {(daily.length ? daily.slice(-12) : Array.from({ length: 12 }, (_, index) => ({ date: String(index + 1), received: 0, sent: 0 }))).map((point) => (
              <div key={point.date} className="flex h-full flex-1 items-end">
                <div className="mx-auto w-full max-w-7 rounded-t bg-ink" style={{ height: `${Math.max(4, (Math.max(point.received, point.sent) / peak) * 100)}%`, opacity: 0.78 }} title={point.date} />
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-[13px] border border-line bg-card p-4">
          <b className="text-sm">Payment Distribution</b>
          <p className="mt-1 text-[11px] text-muted">By payment mode</p>
          <div className="flex items-center justify-around gap-4 py-4">
            <div className="relative h-36 w-36 shrink-0 rounded-full" style={{ background: `conic-gradient(var(--mm-text) 0 ${bank}%, #888 ${bank}% ${bank + upi}%, #d0d0d0 ${bank + upi}% 100%)` }}>
              <div className="absolute inset-7 rounded-full bg-card" />
            </div>
            <div className="grid gap-3 text-xs text-muted">
              <span>Bank <b className="text-ink">{bank}%</b></span>
              <span>UPI <b className="text-ink">{upi}%</b></span>
              <span>Cash <b className="text-ink">{cash}%</b></span>
            </div>
          </div>
        </section>
      </div>
      <section className="mt-3.5 rounded-[13px] border border-line bg-card p-4">
        <b className="text-sm">Quick Actions</b>
        <p className="mt-1 text-[11px] text-muted">Common business operations</p>
        <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-3">
          <Link to="/app/transactions" search={{ type: "transfer" }} className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><ArrowDownLeft size={19} /> New Transaction</Link>
          <Link to="/app/customers" search={{ view: "all" }} className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><Users size={19} /> Add Customer</Link>
          <Link to="/app/cards" className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><CreditCard size={19} /> Card Usage</Link>
          <Link to="/app/dues" className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><Wallet size={19} /> Receive Payment</Link>
          <Link to="/app/accounts" className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><Landmark size={19} /> Cash Deposit</Link>
          <Link to="/app/expenses" className="flex flex-col items-center gap-2 rounded-xl border border-line px-2 py-4 text-center text-[11px] font-semibold hover:bg-paper-2"><Receipt size={19} /> Add Expense</Link>
        </div>
      </section>
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-[13px] border border-line bg-card p-4">
          <div className="mb-2 flex items-center justify-between"><div><b className="text-sm">Recent Transactions</b><p className="mt-1 text-[11px] text-muted">Latest entries</p></div><Link to="/app/transactions" search={{ type: "all" }} className="text-[11px] text-muted">View all →</Link></div>
          {rows.length === 0 ? <p className="py-6 text-sm text-muted">No transactions yet.</p> : rows.map((row) => (
            <Link key={row.id} to="/app/transactions/$id" params={{ id: row.id }} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <span className="rounded-lg border border-line p-2"><ArrowLeftRight size={16} /></span>
              <span className="min-w-0 flex-1"><b className="block truncate text-xs">{row.customerName ?? "Customer"}</b><small className="text-[10px] text-muted">{row.serviceType === "PAYMENT_WITHDRAWAL" ? "Withdrawal" : "Transfer"} · {row.date}</small></span>
              <span className="text-right"><b className="block text-xs">{format(row.principal)}</b><small className="text-[10px] text-muted">{row.status.replaceAll("_", " ")}</small></span>
            </Link>
          ))}
        </section>
        <section className="rounded-[13px] border border-line bg-card p-4">
          <div className="mb-2 flex items-center justify-between"><div><b className="text-sm">Money Due Overview</b><p className="mt-1 text-[11px] text-muted">Outstanding amounts</p></div><Link to="/app/dues" className="text-[11px] text-muted">View details →</Link></div>
          <div className="flex justify-between border-b border-line py-3.5 text-sm"><span className="text-muted">Total Receivable</span><b>{data?.balances?.receivable ? format(data.balances.receivable) : "—"}</b></div>
          <div className="flex justify-between border-b border-line py-3.5 text-sm"><span className="text-muted">Total Payable</span><b>{data?.balances?.payable ? format(data.balances.payable) : "—"}</b></div>
          <div className="flex justify-between py-3.5 text-sm"><span className="text-muted">Pending Transactions</span><b>{data?.counts.pending ?? "—"}</b></div>
        </section>
      </div>
    </div>
  );
}
