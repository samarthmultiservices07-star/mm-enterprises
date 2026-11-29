import { createFileRoute, Link } from "@tanstack/react-router";
export const Route = createFileRoute("/terms")({ component: Page });
function Page() {
  return <main className="mx-auto max-w-2xl px-5 py-12"><Link to="/" className="text-sm text-pine">Home</Link><h1 className="mt-4 font-display text-4xl">Terms</h1><p className="mt-4 text-sm leading-relaxed text-muted">Posted journals are not edited. A correction is a reversal. Commission is income. Moving money between your own accounts is not income and not an expense.</p></main>;
}
