import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useBooksQuery } from "@/components/books";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { deactivateEmployee, inviteEmployee, listEmployees, updateEmployeeModules } from "@/lib/mm/api";
import { GRANTABLE_MODULES, type ModuleId } from "@/lib/mm/modules";
import { STAFF_PRESETS } from "@/lib/mm/services";

export const Route = createFileRoute("/app/team")({ component: TeamPage });

function TeamPage() {
  const books = useBooksQuery();
  const owner = books.data?.ok && books.data.data.business?.role === "OWNER";
  const client = useQueryClient();
  const people = useQuery({ queryKey: ["team"], queryFn: () => listEmployees(), enabled: Boolean(owner) });
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState<string[]>(["transactions", "customers", "dues"]);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  if (!owner) return <p className="text-sm">Team management is for the owner.</p>;
  return (
    <div className="space-y-5">
      <h1 className="text-[25px] font-semibold tracking-tight">Staff</h1>
      <p className="max-w-xl text-sm text-muted">Pick a role, then adjust the modules. Only you can change access. Deactivating a person closes their login and keeps their history.</p>
      <div className="flex flex-wrap gap-2">
        {STAFF_PRESETS.map((preset) => (
          <button key={preset.id} type="button" className="rounded-full border border-line px-3 py-1 text-xs" onClick={() => setPicked(preset.modules)}>{preset.label}</button>
        ))}
      </div>
      <Card>
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (picked.length === 0) { setError("Select at least one module"); return; }
          const result = await inviteEmployee({ data: { email, modules: picked } });
          if (!result.ok) setError(result.error);
          else { setError(""); setCode(result.data.code); setEmail(""); await client.invalidateQueries({ queryKey: ["team"] }); }
        }}>
          <Field label="Employee email"><TextInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
          <Picker selected={picked} onChange={setPicked} />
          <Button type="submit">Create invite</Button>
        </form>
        {code ? <p className="mt-3 text-sm">Invite code <span className="font-medium">{code}</span></p> : null}
        {error ? <Notice>{error}</Notice> : null}
      </Card>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {people.data?.ok ? people.data.data.people.map((person) => (
            <li key={person.id} className="py-4">
              <div className="flex items-center justify-between gap-2">
                <div><p className="font-medium">{person.name}</p><p className="text-xs text-muted">{person.email} · {person.role} · {person.status}</p></div>
                {person.role === "EMPLOYEE" && person.status === "ACTIVE" ? <Button type="button" variant="ghost" onClick={async () => { const result = await deactivateEmployee({ data: { id: person.id } }); if (!result.ok) setError(result.error); else await client.invalidateQueries({ queryKey: ["team"] }); }}>Deactivate</Button> : null}
              </div>
              {person.role === "EMPLOYEE" && person.status === "ACTIVE" ? <Editor id={person.id} modules={person.modules} onDone={() => client.invalidateQueries({ queryKey: ["team"] })} onError={setError} /> : null}
            </li>
          )) : null}
        </ul>
        <h2 className="mt-4 font-medium">Invites</h2>
        <ul className="mt-2 text-sm text-muted">
          {people.data?.ok ? people.data.data.invites.map((invite) => <li key={invite.id}>{invite.email} · {invite.code} · {invite.status} · {GRANTABLE_MODULES.filter((item) => invite.modules.includes(item.id)).map((item) => item.label).join(", ")}</li>) : null}
        </ul>
      </Card>
    </div>
  );
}

function Picker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {GRANTABLE_MODULES.map((item) => {
        const on = selected.includes(item.id);
        return (
          <label key={item.id} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm">
            <input type="checkbox" checked={on} onChange={() => onChange(on ? selected.filter((id) => id !== item.id) : [...selected, item.id])} />
            {item.label}
          </label>
        );
      })}
    </div>
  );
}

function Editor({ id, modules, onDone, onError }: { id: string; modules: ModuleId[]; onDone: () => Promise<void>; onError: (value: string) => void }) {
  const [picked, setPicked] = useState<string[]>(modules);
  return (
    <div className="mt-3 space-y-3">
      <Picker selected={picked} onChange={setPicked} />
      <Button type="button" variant="quiet" onClick={async () => {
        const result = await updateEmployeeModules({ data: { id, modules: picked } });
        if (!result.ok) onError(result.error);
        else { onError(""); await onDone(); }
      }}>Save access</Button>
    </div>
  );
}
