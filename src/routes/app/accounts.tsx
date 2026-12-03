import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allows, newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { SourceFields } from "@/components/source-fields";
import { listSources, postAdjustment, postOpening, revealBank, saveBank, transferFunds } from "@/lib/mm/api";

export const Route = createFileRoute("/app/accounts")({ component: Page });

function Page() {
  const books = useBooksQuery();
  const business = books.data?.ok ? books.data.data.business : null;
  const open = allows(business, "accounts");
  const isOwner = business?.role === "OWNER";
  const client = useQueryClient();
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => listSources() });
  const data = sources.data?.ok ? sources.data.data : null;
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [date, setDate] = useState("");
  const [bank, setBank] = useState({ bankName: "", holderName: "", accountNumber: "", ifsc: "", branch: "", nickname: "", openingBalance: "" });
  const [transfer, setTransfer] = useState({ sourceMethod: "CASH", sourceBankId: "", destMethod: "BANK", destBankId: "", amount: "" });
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  if (!open) return <p className="text-sm">The owner has not opened accounts for your sign-in.</p>;
  async function refresh() { await client.invalidateQueries({ queryKey: ["sources"] }); await client.invalidateQueries({ queryKey: ["dash"] }); }
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Bank and cash</h1>
      <p className="text-sm text-muted">Add every bank account here — ICICI, HDFC, and any others. The transaction form only chooses one of these. It does not add a new account.</p>
      {error ? <Notice>{error}</Notice> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card><p className="text-xs text-muted">Cash</p><p className="text-2xl">{data?.cash ? format(data.cash) : "—"}</p></Card>
        <Card><p className="text-xs text-muted">UPI</p><p className="text-2xl">{data?.upi ? format(data.upi) : "—"}</p></Card>
      </div>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {data?.banks.map((item) => (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p>{item.bankName} · {item.nickname}</p><p className="text-xs text-muted">{revealed[item.id] ?? item.masked} {item.active ? "" : "· inactive"}</p></div>
                <div className="flex items-center gap-2">
                  <span>{item.balance ? format(item.balance) : ""}</span>
                  {isOwner ? <Button type="button" variant="ghost" onClick={async () => { const result = await revealBank({ data: { id: item.id } }); if (result.ok) setRevealed((prev) => ({ ...prev, [item.id]: result.data.accountNumber })); else setError(result.error); }}>Show number</Button> : null}
                </div>
              </div>
              {item.activity?.length ? (
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  {item.activity.map((line, index) => (
                    <li key={`${item.id}-${index}`} className="flex justify-between gap-3">
                      <span>{line.date} · {line.added ? "Money in" : "Money out"} · {line.narration}</span>
                      <b className="text-ink">{line.added ? "+" : "−"}{format(line.amount)}</b>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-xs text-muted">No money in or out on this bank yet.</p>}
            </li>
          ))}
        </ul>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const result = await saveBank({ data: { ...bank, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error);
          else { setError(""); setBank({ bankName: "", holderName: "", accountNumber: "", ifsc: "", branch: "", nickname: "", openingBalance: "" }); await refresh(); }
        }}>
          <Field label="Bank"><TextInput value={bank.bankName} onChange={(event) => setBank({ ...bank, bankName: event.target.value })} required /></Field>
          <Field label="Holder"><TextInput value={bank.holderName} onChange={(event) => setBank({ ...bank, holderName: event.target.value })} required /></Field>
          <Field label="Account number"><TextInput value={bank.accountNumber} onChange={(event) => setBank({ ...bank, accountNumber: event.target.value })} required /></Field>
          <Field label="Nickname"><TextInput value={bank.nickname} onChange={(event) => setBank({ ...bank, nickname: event.target.value })} required /></Field>
          <Field label="Opening balance"><TextInput inputMode="decimal" value={bank.openingBalance} onChange={(event) => setBank({ ...bank, openingBalance: event.target.value })} /></Field>
          <div className="flex items-end"><Button type="submit">Add bank</Button></div>
        </form>
      </Card>
      <Card>
        <h2 className="font-medium">Opening cash</h2>
        <Opening target="CASH" date={date} onError={setError} onDone={refresh} />
        <h2 className="mt-4 font-medium">Fund transfer</h2>
        <p className="text-sm text-muted">Not income and not an expense.</p>
        <form className="mt-3 space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const result = await transferFunds({ data: { ...transfer, date, idempotencyKey: newKey() } });
          if (!result.ok) setError(result.error); else { setError(""); await refresh(); }
        }}>
          <SourceFields label="From" method={transfer.sourceMethod} bankId={transfer.sourceBankId} sources={data ?? undefined} onMethod={(value) => setTransfer({ ...transfer, sourceMethod: value })} onBank={(value) => setTransfer({ ...transfer, sourceBankId: value })} />
          <SourceFields label="To" method={transfer.destMethod} bankId={transfer.destBankId} sources={data ?? undefined} onMethod={(value) => setTransfer({ ...transfer, destMethod: value })} onBank={(value) => setTransfer({ ...transfer, destBankId: value })} />
          <Field label="Amount"><TextInput inputMode="decimal" value={transfer.amount} onChange={(event) => setTransfer({ ...transfer, amount: event.target.value })} required /></Field>
          <Button type="submit">Transfer</Button>
        </form>
        <h2 className="mt-4 font-medium">Adjustment</h2>
        <Adjust date={date} sources={data ?? undefined} onError={setError} onDone={refresh} />
      </Card>
    </div>
  );
}

function Opening({ target, date, onError, onDone }: { target: "CASH" | "UPI"; date: string; onError: (value: string) => void; onDone: () => Promise<void> }) {
  const [amount, setAmount] = useState("");
  return <form className="mt-3 flex gap-2" onSubmit={async (event) => { event.preventDefault(); const result = await postOpening({ data: { target, amount, date, idempotencyKey: newKey() } }); if (!result.ok) onError(result.error); else { onError(""); setAmount(""); await onDone(); } }}><Field label={target === "CASH" ? "Cash opening" : "UPI opening"}><TextInput inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field><div className="flex items-end"><Button type="submit" variant="quiet">Post</Button></div></form>;
}

function Adjust({ date, sources, onError, onDone }: { date: string; sources?: { banks: { id: string; nickname: string; active: boolean }[] }; onError: (value: string) => void; onDone: () => Promise<void> }) {
  const [form, setForm] = useState({ target: "CASH", bankAccountId: "", increase: "yes", amount: "", narration: "" });
  return <form className="mt-3 space-y-3" onSubmit={async (event) => { event.preventDefault(); const result = await postAdjustment({ data: { ...form, increase: form.increase === "yes", date, idempotencyKey: newKey() } }); if (!result.ok) onError(result.error); else { onError(""); await onDone(); } }}><SourceFields label="Account" method={form.target} bankId={form.bankAccountId} sources={sources} onMethod={(value) => setForm({ ...form, target: value })} onBank={(value) => setForm({ ...form, bankAccountId: value })} /><Field label="Amount"><TextInput inputMode="decimal" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required /></Field><Field label="Why"><TextInput value={form.narration} onChange={(event) => setForm({ ...form, narration: event.target.value })} required /></Field><Button type="submit">Post adjustment</Button></form>;
}
