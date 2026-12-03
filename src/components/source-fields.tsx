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

export function ChannelFields({ label, hint, mode, amount, channel, bankId, sources, onChannel, onBank }: { label: string; hint?: string; mode?: "out" | "in"; amount?: number; channel: "CASH" | "ONLINE"; bankId: string; sources?: Sources; onChannel: (value: "CASH" | "ONLINE") => void; onBank: (value: string) => void }) {
  const banks = sources?.banks.filter((item) => item.active) ?? [];
  const chosenBank = banks.find((item) => item.id === bankId);
  const chosen = channel === "CASH" ? sources?.cash : bankId === "UPI" ? sources?.upi : chosenBank?.balance;
  const accountName = channel === "CASH" ? "cash" : bankId === "UPI" ? "UPI" : chosenBank ? `${chosenBank.bankName ?? "Bank"} · ${chosenBank.nickname}` : "the account you choose";
  const now = Number(String(chosen ?? "").replace(/,/g, ""));
  const moving = amount && amount > 0 ? amount : 0;
  const after = Number.isFinite(now) ? now + (mode === "out" ? -moving : moving) : null;
  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <Field label={label} hint={hint}>
        <Select value={channel} onChange={(event) => onChannel(event.target.value === "ONLINE" ? "ONLINE" : "CASH")}>
          <option value="CASH">Cash</option>
          <option value="ONLINE">Bank account</option>
        </Select>
      </Field>
      {channel === "ONLINE" ? (
        <Field label="Which bank">
          <Select value={bankId} onChange={(event) => onBank(event.target.value)} required>
            <option value="">Choose ICICI, HDFC, or another saved account</option>
            <option value="UPI">UPI</option>
            {banks.map((item) => <option key={item.id} value={item.id}>{item.bankName ?? "Bank"} · {item.nickname}{item.masked ? ` · ${item.masked}` : ""}{item.balance ? ` · ${format(item.balance)}` : ""}</option>)}
          </Select>
        </Field>
      ) : null}
      {moving > 0 && (channel === "CASH" || bankId) ? (
        <p className="text-xs text-ink">{format(moving.toFixed(2))} {mode === "out" ? "will be deducted from" : "will be added to"} {accountName}.{chosen ? ` Now ${format(chosen)}.` : ""}{after != null && chosen ? ` After ${format(after.toFixed(2))}.` : ""}</p>
      ) : <p className="text-xs text-muted">{channel === "CASH" ? "Cash in drawer" : "In this account"} <b className="text-ink">{chosen ? format(chosen) : "—"}</b></p>}
      {channel === "ONLINE" && banks.length === 0 ? <p className="text-xs text-muted">No bank account yet. Add ICICI, HDFC and the others in Bank & Cash. This form does not add accounts.</p> : null}
    </div>
  );
}
