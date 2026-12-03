import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, useBooksQuery } from "@/components/books";
import { Button, Card, format } from "@/components/kit";
import { deskReport, runReport } from "@/lib/mm/api";

export const Route = createFileRoute("/app/reports")({ component: Page });

const KINDS = [
  ["daily", "Daily business"],
  ["transactions", "Transactions"],
  ["profit", "Profit and commission"],
  ["cash", "Cash"],
  ["bank", "Bank"],
  ["customers", "Customer outstanding"],
  ["cards", "Card amount still to pay"],
  ["udhaari", "Udhaari"],
] as const;

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "reports");
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [asOf, setAsOf] = useState("");
  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    setFrom(today.slice(0, 8) + "01");
    setTo(today);
    setAsOf(today);
  }, []);
  const query = useQuery({ queryKey: ["desk-report", kind, from, to], queryFn: () => deskReport({ data: { kind, from, to } }), enabled: open && Boolean(from && to) });
  const trial = useQuery({ queryKey: ["trial", asOf], queryFn: () => runReport({ data: { asOf } }), enabled: open && Boolean(asOf) });
  if (!open) return <p className="text-sm">The owner has not opened reports for your sign-in.</p>;
  const data = query.data?.ok ? query.data.data : null;
  const trialData = trial.data?.ok ? trial.data.data : null;
  function download() {
    if (!data) return;
    const lines = [data.columns.join(","), ...data.rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${kind}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Reports</h1>
          <p className="mt-1 text-xs text-muted">Pending and failed work is left out of profit. Reversals net off. Print or download CSV, which Excel opens.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="date" className="rounded-lg border border-line bg-card px-3 py-2 text-sm" value={from} onChange={(event) => setFrom(event.target.value)} />
          <input type="date" className="rounded-lg border border-line bg-card px-3 py-2 text-sm" value={to} onChange={(event) => setTo(event.target.value)} />
          <Button type="button" variant="quiet" onClick={download}>CSV</Button>
          <Button type="button" variant="quiet" onClick={() => window.print()}>Print</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {KINDS.map(([value, label]) => (
          <button key={value} type="button" className={`rounded-xl border px-3 py-3 text-left text-sm ${kind === value ? "border-pine bg-pine text-on-primary" : "border-line bg-card"}`} onClick={() => setKind(value)}>{label}</button>
        ))}
      </div>
      <Card>
        <p className="text-sm font-medium">{data?.title ?? "Loading…"}</p>
        {data ? <p className="text-xs text-muted">{data.from} to {data.to} · {data.preparedBy} · {data.preparedAt.slice(0, 16).replace("T", " ")}</p> : null}
        <div className="mt-3 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead><tr>{data?.columns.map((column) => <th key={column} className="py-2 pr-3 text-xs text-muted">{column}</th>)}</tr></thead>
            <tbody>{data?.rows.map((row, index) => <tr key={index} className="border-t border-line">{row.map((cell, cellIndex) => <td key={cellIndex} className="py-2 pr-3">{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Card>
      <Card>
        <p className="text-sm">Trial balance {trialData ? (trialData.balanced ? "is balanced" : "is out of balance") : ""} {trialData ? `${format(trialData.debit)} = ${format(trialData.credit)}` : ""}</p>
      </Card>
    </div>
  );
}
