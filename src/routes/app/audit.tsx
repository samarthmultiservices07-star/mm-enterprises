import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { allows, useBooksQuery } from "@/components/books";
import { Card } from "@/components/kit";
import { listAudit } from "@/lib/mm/api";

export const Route = createFileRoute("/app/audit")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const open = allows(books.data?.ok ? books.data.data.business : null, "audit");
  const list = useQuery({ queryKey: ["audit"], queryFn: () => listAudit(), enabled: open });
  if (!open) return <p className="text-sm">The owner has not opened the audit log for your sign-in.</p>;
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Audit</h1>
      <Card><ul className="divide-y divide-line text-sm">{list.data?.ok ? list.data.data.map((row) => <li key={row.id} className="py-2">{row.action} · {row.actor ?? "—"}</li>) : null}</ul></Card>
    </div>
  );
}
