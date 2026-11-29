import { createFileRoute, Link } from "@tanstack/react-router";
export const Route = createFileRoute("/privacy")({ component: Page });
function Page() {
  return <main className="mx-auto max-w-2xl px-5 py-12"><Link to="/" className="text-sm text-pine">Home</Link><h1 className="mt-4 font-display text-4xl">Privacy</h1><p className="mt-4 text-sm leading-relaxed text-muted">Account numbers are stored encrypted and shown in full only to the owner. The app records the desk. It does not send bank or UPI payments.</p></main>;
}
