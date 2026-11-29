import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { listCustomers, saveCustomer } from "@/lib/mm/api";

export const Route = createFileRoute("/app/customers")({ component: Page });

function Page() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState("");
  const list = useQuery({ queryKey: ["customers", search], queryFn: () => listCustomers({ data: { search } }) });
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Customers</h1>
      <Card>
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await saveCustomer({ data: { name, mobile } });
          if (!result.ok) setError(result.error);
          else { setError(""); setName(""); setMobile(""); await client.invalidateQueries({ queryKey: ["customers"] }); }
        }}>
          <Field label="Name"><TextInput value={name} onChange={(event) => setName(event.target.value)} required /></Field>
          <Field label="Mobile"><TextInput value={mobile} onChange={(event) => setMobile(event.target.value)} required /></Field>
          <Button type="submit">Add</Button>
        </form>
        {error ? <Notice>{error}</Notice> : null}
      </Card>
      <Field label="Search"><TextInput value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {list.data?.ok ? list.data.data.map((row) => <li key={String(row.id)} className="py-2">{String(row.name)} · {String(row.mobile)}</li>) : null}
        </ul>
      </Card>
    </div>
  );
}
