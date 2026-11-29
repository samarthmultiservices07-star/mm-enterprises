import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "quiet" }) {
  const styles = { primary: "bg-pine text-on-primary hover:bg-pine-2", ghost: "border border-line bg-card text-ink hover:bg-paper-2", danger: "border border-danger/40 text-danger", quiet: "bg-mist text-ink" }[variant];
  return <button className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-medium disabled:opacity-50 ${styles} ${className}`} {...props} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block space-y-1.5 text-sm"><span className="font-medium">{label}</span>{children}{hint ? <span className="block text-xs text-muted">{hint}</span> : null}</label>;
}

const control = "min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm outline-none focus:border-pine";
export function TextInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${control} ${className}`} {...props} />;
}
export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${control} ${className}`} {...props} />;
}
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-line bg-card p-5 ${className}`}>{children}</section>;
}
export function Notice({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{children}</p>;
}
export function format(value: string) {
  const negative = value.trim().startsWith("-");
  const [whole, frac = "00"] = value.replace("-", "").split(".");
  const head = whole.length > 3 ? whole.slice(0, -3) : "";
  const tail = whole.slice(-3);
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${tail}` : tail || "0";
  return `${negative ? "-" : ""}₹${grouped}.${frac.slice(0, 2).padEnd(2, "0")}`;
}
