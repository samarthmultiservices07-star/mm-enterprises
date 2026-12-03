import { Field, Select, format } from "@/components/kit";

type Bank = { id: string; nickname: string; bankName?: string; masked?: string; active: boolean; balance?: string | null };
type Sources = { cash?: string | null; upi?: string | null; banks: Bank[] };

export function SourceFields({ label, method, bankId, sources, onMethod, onBank }: { label: string; method: string; bankId: string; sources?: Sources; onMethod: (value: string) => void; onBank: (value: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={label}>
        <Select value={method} onChange={(event) => onMethod(event.target.value)}>
          <option value="CASH">Cash</option>
          <option value="BANK">Bank</option>
          <option value="UPI">UPI</option>
        </Select>
      </Field>
      {method === "BANK" ? (
        <Field label="Bank">
          <Select value={bankId} onChange={(event) => onBank(event.target.value)} required>
            <option value="">Choose</option>
            {sources?.banks.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.bankName ? `${item.bankName} · ` : ""}{item.nickname}{item.balance ? ` · ${format(item.balance)}` : ""}</option>)}
          </Select>
        </Field>
      ) : null}
    </div>
  );
}

export function ChannelFields({ channel, bankId, sources, onChannel, onBank }: { channel: "CASH" | "ONLINE"; bankId: string; sources?: Sources; onChannel: (value: "CASH" | "ONLINE") => void; onBank: (value: string) => void }) {
  const banks = sources?.banks.filter((item) => item.active) ?? [];
  const chosen = channel === "CASH" ? sources?.cash : bankId === "UPI" ? sources?.upi : banks.find((item) => item.id === bankId)?.balance;
  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <Field label="Cash or online">
        <Select value={channel} onChange={(event) => onChannel(event.target.value === "ONLINE" ? "ONLINE" : "CASH")}>
          <option value="CASH">Cash</option>
          <option value="ONLINE">Online</option>
        </Select>
      </Field>
      {channel === "ONLINE" ? (
        <Field label="Which bank">
          <Select value={bankId} onChange={(event) => onBank(event.target.value)} required>
            <option value="">Choose a bank account</option>
            <option value="UPI">UPI</option>
            {banks.map((item) => <option key={item.id} value={item.id}>{item.bankName ?? "Bank"} · {item.nickname}{item.masked ? ` · ${item.masked}` : ""}</option>)}
          </Select>
        </Field>
      ) : null}
      <p className="text-xs text-muted">{channel === "CASH" ? "Cash in drawer" : "In this account"} <b className="text-ink">{chosen ? format(chosen) : "—"}</b></p>
      <div className="grid gap-1 text-xs text-muted">
        <span>Cash {sources?.cash ? format(sources.cash) : "—"}</span>
        {banks.map((item) => <span key={item.id}>{item.bankName ?? "Bank"} · {item.nickname} {item.balance ? format(item.balance) : "—"}</span>)}
      </div>
      {channel === "ONLINE" && banks.length === 0 ? <p className="text-xs text-muted">No bank account yet. Add ICICI, HDFC and the others in Bank & Cash. This form does not add accounts.</p> : null}
    </div>
  );
}
