import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, useBooksQuery } from "@/components/books";
import { Card, format } from "@/components/kit";
import { runReport } from "@/lib/mm/api";

export const Route = createFileRoute("/app/reports")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "reports");
  const [asOf, setAsOf] = useState("");
  useEffect(() => { setAsOf(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  const query = useQuery({ queryKey: ["trial", asOf], queryFn: () => runReport({ data: { asOf } }), enabled: open && Boolean(asOf) });
  if (!open) return <p className="text-sm">The owner has not opened reports for your sign-in.</p>;
  const data = query.data?.ok ? query.data.data : null;
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Trial balance</h1>
      <Card>
        <p className="text-sm text-muted">{data ? (data.balanced ? "Debits equal credits." : "Out of balance.") : "Loading…"} {data ? `${format(data.debit)} = ${format(data.credit)}` : ""}</p>
        <table className="mt-3 w-full text-sm"><tbody>
          {data?.rows.map((row) => <tr key={row.code} className="border-t border-line"><td className="py-2">{row.code} {row.name}</td><td>{format(row.debit)}</td><td>{format(row.credit)}</td></tr>)}
        </tbody></table>
      </Card>
    </div>
  );
}
