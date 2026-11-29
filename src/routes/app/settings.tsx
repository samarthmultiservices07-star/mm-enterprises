import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useBooksQuery } from "@/components/books";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { updateSettings } from "@/lib/mm/api";

export const Route = createFileRoute("/app/settings")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const business = books.data?.ok ? books.data.data.business : null;
  const [error, setError] = useState("");
  const [name, setName] = useState(business?.name ?? "");
  const [phone, setPhone] = useState(business?.phone ?? "");
  const [address, setAddress] = useState(business?.address ?? "");
  const [rate, setRate] = useState(business?.commissionRate ?? "1");
  if (business?.role !== "OWNER") return <p className="text-sm">Settings stay with the owner.</p>;
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl">Settings</h1>
      <Card>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const result = await updateSettings({ data: { name, phone, address, commissionRate: rate, recognition: "ON_COLLECTION" } });
          if (!result.ok) setError(result.error); else { setError(""); await books.refetch(); }
        }}>
          <Field label="Business name"><TextInput value={name} onChange={(event) => setName(event.target.value)} required /></Field>
          <Field label="Phone"><TextInput value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
          <Field label="Address"><TextInput value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
          <Field label="Default commission %"><TextInput value={rate} onChange={(event) => setRate(event.target.value)} /></Field>
          <p className="text-xs text-muted">Commission is recognised when the customer pays. It is income, not part of the principal.</p>
          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit">Save</Button>
        </form>
      </Card>
    </div>
  );
}
