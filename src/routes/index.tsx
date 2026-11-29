import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Landmark, ShieldCheck, Wallet } from "lucide-react";
import { Card } from "@/components/kit";
import { getPublicProfile } from "@/lib/mm/api";
import { SHOP } from "@/lib/mm/shop";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line/80 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <a href="#services" className="flex items-center gap-2 font-display text-lg">
            <img src="/logo.png" alt="" className="h-11 w-11 rounded-full object-cover" />
            MM Enterprises
          </a>
          <nav className="hidden items-center gap-5 text-sm text-muted md:flex">
            <a href="#services" className="hover:text-ink">Services</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#contact" className="hover:text-ink">Contact</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" search={{ mode: "up" }} className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm">Sign up</Link>
            <Link to="/login" search={{ mode: "in" }} className="inline-flex min-h-11 items-center rounded-xl bg-pine px-4 text-sm font-medium text-on-primary">Log in</Link>
          </div>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[1fr_auto] md:py-24">
        <div className="max-w-xl space-y-6">
          <p className="text-sm font-medium text-pine">{SHOP.tagline}</p>
          <h1 className="font-display text-5xl leading-none md:text-6xl">Payment made simple.</h1>
          <p className="max-w-md text-lg text-muted">A ledger for a money-transfer desk. Record what the customer paid, where it was sent, and the commission you actually earned.</p>
          <div className="flex flex-wrap gap-3">
            <Link to="/login" search={{ mode: "up" }} className="inline-flex min-h-11 items-center rounded-xl bg-pine px-4 text-sm font-medium text-on-primary">Sign up</Link>
            <Link to="/login" search={{ mode: "in" }} className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm">Log in</Link>
          </div>
        </div>
        <img src="/logo.png" alt="MM Enterprises" className="mx-auto h-56 w-56 rounded-full object-cover shadow-sm md:h-72 md:w-72" />
      </section>
      <section id="services" className="border-t border-line px-5 py-16">
        <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-2">
          {[
            [ArrowRight, "Payment transfers", "Customer-first or business-first. Collection and payout stay separate."],
            [Wallet, "Withdrawals", "Principal goes to the customer. Commission is income, never mixed into the principal."],
            [Landmark, "Cash, bank, and UPI", "Each bank has its own ledger. Transfers between them are not income."],
            [ShieldCheck, "A real ledger", "Every posting balances. Corrections are reversals, not silent edits."],
          ].map(([Icon, title, copy]) => (
            <Card key={String(title)}>
              <Icon className="h-5 w-5 text-pine" />
              <h2 className="mt-3 text-lg font-medium">{String(title)}</h2>
              <p className="mt-1 text-sm text-muted">{String(copy)}</p>
            </Card>
          ))}
        </div>
      </section>
      <section id="how" className="px-5 py-16">
        <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-4">
          {["Sign up with email and a password", "Set opening cash through the ledger", "Record money only when it moves", "Close the day against a cash count"].map((text, index) => (
            <div key={text} className="rounded-3xl border border-line p-5"><span className="font-display text-2xl text-pine">{index + 1}</span><p className="mt-3 text-sm">{text}</p></div>
          ))}
        </div>
      </section>
      <Contact />
      <footer className="border-t border-line px-5 py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-6xl justify-between"><p>MM Enterprises · Payment made simple</p><div className="flex gap-4"><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></div></div>
      </footer>
    </div>
  );
}

function Contact() {
  const [profile, setProfile] = useState<{ name: string; phone: string | null; email: string | null; address: string | null } | null>(null);
  useEffect(() => { void getPublicProfile().then(setProfile); }, []);
  return (
    <section id="contact" className="border-t border-line px-5 py-16">
      <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl">Contact</h2>
          <p className="mt-3 text-sm text-muted">This app records the business. It does not send UPI or bank transfers by itself.</p>
        </div>
        <Card>
          <img src="/logo.png" alt="" className="h-16 w-16 rounded-full object-cover" />
          <p className="mt-3 font-medium">{SHOP.name}</p>
          <p className="mt-2 text-sm text-muted">{SHOP.address}</p>
          <p className="mt-2 text-sm">
            {SHOP.phones.map((phone, index) => (
              <span key={phone}>
                {index > 0 ? ", " : null}
                <a className="text-pine" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>
              </span>
            ))}
          </p>
          <p className="mt-1 text-sm text-muted">{profile?.email || "Email not published yet."}</p>
        </Card>
      </div>
    </section>
  );
}
