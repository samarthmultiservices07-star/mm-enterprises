import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Card, Field, Notice, TextInput } from "@/components/kit";
import { authClient } from "@/lib/auth/client";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { mode: "in" | "up" } => ({ mode: search.mode === "up" ? "up" : "in" }),
  component: LoginPage,
});

function LoginPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const [mode, setMode] = useState<"in" | "up">(search.mode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center px-5 py-10">
      <div className="w-full space-y-6">
        <Link to="/" className="flex items-center gap-2 font-display text-lg">
          <img src="/logo.png" alt="" className="h-11 w-11 rounded-full object-cover" />
          MM Enterprises
        </Link>
        <Card>
          <h1 className="font-display text-3xl">{mode === "up" ? "Create your account" : "Log in"}</h1>
          <p className="mt-2 text-sm text-muted">Email and password only. There is no one-time code. An employee uses the email on the invite, then enters the code after signing in.</p>
          <form className="mt-5 space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            setPending(true);
            const result = mode === "up"
              ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
              : await authClient.signIn.email({ email: email.trim(), password });
            setPending(false);
            if (result.error) { setError(result.error.message ?? "Could not sign in"); return; }
            await router.navigate({ to: "/app" });
          }}>
            {mode === "up" ? <Field label="Your name"><TextInput value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" /></Field> : null}
            <Field label="Email"><TextInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></Field>
            <Field label="Password" hint="At least 8 characters"><TextInput type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete={mode === "up" ? "new-password" : "current-password"} /></Field>
            {error ? <Notice>{error}</Notice> : null}
            <Button type="submit" className="w-full" disabled={pending}>{pending ? "Please wait…" : mode === "up" ? "Sign up" : "Log in"}</Button>
          </form>
          <button type="button" className="mt-3 text-sm text-pine" onClick={() => setMode(mode === "up" ? "in" : "up")}>{mode === "up" ? "Already have an account? Log in" : "New here? Sign up"}</button>
        </Card>
      </div>
    </main>
  );
}
