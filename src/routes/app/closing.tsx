import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { closingPreview, confirmClosing, listClosings } from "@/lib/mm/api";

export const Route = createFileRoute("/app/closing")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "closing");
  const client = useQueryClient();
  const [date, setDate] = useState("");
  const [actual, setActual] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  const preview = useQuery({ queryKey: ["close", date], queryFn: () => closingPreview({ data: { date } }), enabled: open && Boolean(date) });
  const history = useQuery({ queryKey: ["closings"], queryFn: () => listClosings(), enabled: open });
  if (!open) return <p className="text-sm">The owner has not opened day close for your sign-in.</p>;
  const expected = preview.data?.ok ? preview.data.data.expectedCash : null;
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Day close</h1>
      {error ? <Notice>{error}</Notice> : null}
      <Card>
        <p className="text-sm">Cash in drawer {expected ? format(expected) : "…"}</p>
        <ul className="mt-3 divide-y divide-line text-sm">
          {preview.data?.ok ? preview.data.data.banks.map((bank) => <li key={bank.name} className="flex justify-between py-2"><span>{bank.name}</span><b>{format(bank.balance)}</b></li>) : null}
          {preview.data?.ok ? <li className="flex justify-between py-2"><span>UPI</span><b>{format(preview.data.data.upi)}</b></li> : null}
        </ul>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await confirmClosing({ data: { date, actualCash: actual, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error);
          else { setError(""); await client.invalidateQueries({ queryKey: ["closings"] }); await client.invalidateQueries({ queryKey: ["close"] }); }
        }}>
          <Field label="Counted cash"><TextInput inputMode="decimal" value={actual} onChange={(event) => setActual(event.target.value)} required /></Field>
          <Button type="submit">Close the day</Button>
        </form>
      </Card>
      <Card><ul className="text-sm">{history.data?.ok ? history.data.data.map((row) => <li key={row.id} className="py-1">{row.closing_date} · variance {format(String(row.variance))}</li>) : null}</ul></Card>
    </div>
  );
}
