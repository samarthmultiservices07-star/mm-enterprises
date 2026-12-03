import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useBooksQuery } from "@/components/books";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { ThemeSwitch } from "@/components/theme";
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
  const [gst, setGst] = useState(business?.gst ?? "");
  const [ownerName, setOwnerName] = useState(business?.ownerName ?? "");
  const [creditLimit, setCreditLimit] = useState(business?.defaultCreditLimit ?? "50000");
  const [dueDays, setDueDays] = useState(String(business?.defaultDueDays ?? 30));
  const owner = business?.role === "OWNER";
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Settings</h1>
      <Card>
        <ThemeSwitch labeled />
        <p className="mt-2 text-xs text-muted">Saved on this sign-in. The public site stays white.</p>
      </Card>
      {owner ? (
      <Card>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const result = await updateSettings({ data: { name, phone, address, commissionRate: rate, recognition: "ON_COLLECTION", gst, ownerName, defaultCreditLimit: creditLimit, defaultDueDays: dueDays } });
          if (!result.ok) setError(result.error); else { setError(""); await books.refetch(); }
        }}>
          <Field label="Business name"><TextInput value={name} onChange={(event) => setName(event.target.value)} required /></Field>
          <Field label="Phone"><TextInput value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
          <Field label="Address"><TextInput value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
          <Field label="Owner name"><TextInput value={ownerName} onChange={(event) => setOwnerName(event.target.value)} /></Field>
          <Field label="GST"><TextInput value={gst} onChange={(event) => setGst(event.target.value)} /></Field>
          <Field label="Default credit limit"><TextInput value={creditLimit} onChange={(event) => setCreditLimit(event.target.value)} /></Field>
          <Field label="Default due days"><TextInput value={dueDays} onChange={(event) => setDueDays(event.target.value)} /></Field>
          <Field label="Usual charge %"><TextInput value={rate} onChange={(event) => setRate(event.target.value)} /></Field>
          <p className="text-xs text-muted">Our charge is counted when the customer pays. It is our earning, not part of the transfer amount.</p>
          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit">Save</Button>
        </form>
      </Card>
      ) : <p className="text-sm text-muted">Business details stay with the owner. Your theme is your own.</p>}
    </div>
  );
}
