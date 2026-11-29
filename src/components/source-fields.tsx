import { Field, Select } from "@/components/kit";

type Sources = { banks: { id: string; nickname: string; active: boolean }[] };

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
            {sources?.banks.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.nickname}</option>)}
          </Select>
        </Field>
      ) : null}
    </div>
  );
}
