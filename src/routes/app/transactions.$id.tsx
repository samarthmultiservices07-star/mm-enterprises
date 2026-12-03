import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { newKey, useBooksQuery } from "@/components/books";
import { Button, Card, Field, format, Notice, TextInput } from "@/components/kit";
import { ChannelFields } from "@/components/source-fields";
import { failTransaction, listSources, postCollection, postPayout, reverseTransaction, transactionDetail } from "@/lib/mm/api";

export const Route = createFileRoute("/app/transactions/$id")({ component: Detail });

function Detail() {
  const { id } = Route.useParams();
  const books = useBooksQuery();
  const isOwner = books.data?.ok && books.data.data.business?.role === "OWNER";
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["txn", id], queryFn: () => transactionDetail({ data: { id } }) });
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => listSources() });
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [channel, setChannel] = useState<"CASH" | "ONLINE">("CASH");
  const [bank, setBank] = useState("");
  useEffect(() => { setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())); }, []);
  if (!query.data) return <p className="text-sm text-muted">Loading…</p>;
  if (!query.data.ok) return <Notice>{query.data.error}</Notice>;
  const txn = query.data.data.transaction;
  const closed = txn.status === "REVERSED" || txn.status === "FAILED" || txn.status === "COMPLETED";
  const sourceData = sources.data?.ok ? sources.data.data : undefined;
  async function act(kind: "collect" | "payout" | "reverse" | "fail") {
    const method = channel === "CASH" ? "CASH" : bank === "UPI" ? "UPI" : "BANK";
    if ((kind === "collect" || kind === "payout") && method === "BANK" && !bank) { setError("Choose the bank account."); return; }
    const idempotencyKey = newKey();
    const result = kind === "collect" ? await postCollection({ data: { id, amount, method, bankAccountId: method === "BANK" ? bank : "", date, idempotencyKey } })
      : kind === "payout" ? await postPayout({ data: { id, amount, method, bankAccountId: method === "BANK" ? bank : "", date, idempotencyKey } })
        : kind === "reverse" ? await reverseTransaction({ data: { id, idempotencyKey } })
          : await failTransaction({ data: { id } });
    if (!result.ok) { setError(result.error); return; }
    setError("");
    await client.invalidateQueries({ queryKey: ["txn", id] });
  }
  return (
    <div className="space-y-5">
      <Link to="/app/transactions" search={{ type: "all" }} className="text-sm text-pine">All transactions</Link>
      <h1 className="text-[25px] font-semibold tracking-tight">{txn.customerName}</h1>
      <p className="text-sm text-muted">{txn.date} · {txn.serviceType === "PAYMENT_WITHDRAWAL" ? "Withdrawal" : "Transfer"} · {txn.status.replaceAll("_", " ")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><p className="text-xs text-muted">Transfer amount</p><p className="text-xl">{format(txn.principal)}</p></Card>
        <Card><p className="text-xs text-muted">Our charge {txn.commissionRate}%</p><p className="text-xl">{format(txn.commission)}</p></Card>
        <Card><p className="text-xs text-muted">Customer pays</p><p className="text-xl">{format(txn.customerTotal)}</p></Card>
      </div>
      <Card><p className="text-sm">Money in {format(txn.collected)} · Money out {format(txn.paidOut)} · Kept with us {format(txn.held)} · Still to receive {format(txn.receivable)}</p></Card>
      {!closed ? (
        <Card className="space-y-3">
          <ChannelFields label="Cash or bank" hint="Money coming in is added here. Money going out leaves from here." channel={channel} bankId={bank} sources={sourceData} onChannel={setChannel} onBank={setBank} />
          <Field label="Amount"><TextInput inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void act("collect")}>Money coming in</Button>
            <Button type="button" variant="quiet" onClick={() => void act("payout")}>Money going out</Button>
            <Button type="button" variant="ghost" onClick={() => void act("fail")}>Mark failed</Button>
            {isOwner ? <Button type="button" variant="danger" onClick={() => void act("reverse")}>Reverse</Button> : null}
          </div>
          {error ? <Notice>{error}</Notice> : null}
        </Card>
      ) : null}
      <Card>
        <h2 className="font-medium">Ledger</h2>
        <table className="mt-3 w-full text-sm"><tbody>
          {query.data.data.journal.map((line, index) => <tr key={index} className="border-t border-line"><td className="py-2">{line.account}</td><td>{format(line.debit)}</td><td>{format(line.credit)}</td></tr>)}
        </tbody></table>
      </Card>
    </div>
  );
}
