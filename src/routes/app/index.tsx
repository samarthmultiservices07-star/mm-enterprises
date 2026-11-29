import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useBooksQuery } from "@/components/books";
import { Card, format, Select } from "@/components/kit";
import { FlowChart } from "@/components/flow-chart";
import { getDashboard } from "@/lib/mm/api";

export const Route = createFileRoute("/app/")({ component: Dashboard });

function Dashboard() {
  const books = useBooksQuery();
  const role = books.data?.ok ? books.data.data.business?.role : "EMPLOYEE";
  const [preset, setPreset] = useState("today");
  const query = useQuery({ queryKey: ["dash", preset], queryFn: () => getDashboard({ data: { preset } }) });
  const data = query.data?.ok ? query.data.data : null;
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">{role === "OWNER" ? "Desk" : "My desk"}</h1>
          <p className="text-sm text-muted">{data?.range.label ?? "Loading…"}</p>
        </div>
        <Select value={preset} onChange={(event) => setPreset(event.target.value)} className="w-auto">
          <option value="today">Today</option>
          <option value="this_month">This month</option>
          <option value="this_fy">This financial year</option>
        </Select>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {role === "OWNER" ? <Card><p className="text-xs text-muted">Available</p><p className="text-2xl">{data?.balances?.available ? format(data.balances.available) : "—"}</p><p className="text-xs text-muted">Cash + active banks + active UPI</p></Card> : null}
        <Card><p className="text-xs text-muted">Commission</p><p className="text-2xl">{data ? format(data.flows.commission) : "—"}</p></Card>
        <Card><p className="text-xs text-muted">Open transactions</p><p className="text-2xl">{data?.counts.pending ?? "—"}</p></Card>
      </div>
      {data?.daily?.length ? <FlowChart points={data.daily} /> : null}
    </div>
  );
}
