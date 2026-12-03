import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { allows, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { listServices, saveService } from "@/lib/mm/api";
import { serviceLabel } from "@/lib/mm/services";

export const Route = createFileRoute("/app/commission")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const business = books.data?.ok ? books.data.data.business : null;
  const open = allows(business, "commission");
  const owner = business?.role === "OWNER";
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["services"], queryFn: () => listServices(), enabled: open });
  const [error, setError] = useState("");
  if (!open) return <p className="text-sm">The owner has not opened commission for your sign-in.</p>;
  const rows = list.data?.ok ? list.data.data : [];
  const earned = rows.reduce((total, row) => total + Number(row.earned || 0), 0);
  const pending = rows.reduce((total, row) => total + Number(row.pending || 0), 0);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[25px] font-semibold tracking-tight">Commission</h1>
        <p className="mt-1 text-xs text-muted">Each service has its own rate, a percent or a fixed amount. A failed transaction records no commission. Receiving it later is not a second income entry.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card><p className="text-xs text-muted">Received</p><p className="text-2xl">{format(earned.toFixed(2))}</p></Card>
        <Card><p className="text-xs text-muted">Pending</p><p className="text-2xl">{format(pending.toFixed(2))}</p></Card>
      </div>
      {error ? <Notice>{error}</Notice> : null}
      <div className="space-y-3">
        {rows.map((row) => (
          <Card key={row.serviceType}>
            <form className="grid gap-3 sm:grid-cols-4" onSubmit={async (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const result = await saveService({ data: {
                serviceType: row.serviceType,
                enabled: data.get("enabled") === "on",
                calc: String(data.get("calc")),
                rate: String(data.get("rate")),
                fixed: String(data.get("fixed")),
              } });
              if (!result.ok) setError(result.error); else { setError(""); await client.invalidateQueries({ queryKey: ["services"] }); }
            }}>
              <div className="sm:col-span-4"><b>{serviceLabel(row.serviceType)}</b><p className="text-xs text-muted">{row.entries} entries · earned {format(row.earned)} · pending {format(row.pending)}</p></div>
              <Field label="How"><select name="calc" defaultValue={row.calc} className="min-h-11 w-full rounded-lg border border-line bg-card px-3" disabled={!owner}><option value="PERCENT">Percent</option><option value="FIXED">Fixed amount</option></select></Field>
              <Field label="Percent"><TextInput name="rate" defaultValue={row.rate} disabled={!owner} /></Field>
              <Field label="Fixed ₹"><TextInput name="fixed" defaultValue={row.fixed} disabled={!owner} /></Field>
              <label className="flex items-end gap-2 pb-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={row.enabled} disabled={!owner} /> On</label>
              {owner ? <div className="sm:col-span-4"><Button type="submit">Save rate</Button></div> : null}
            </form>
          </Card>
        ))}
      </div>
    </div>
  );
}
