import { createFileRoute, Outlet } from "@tanstack/react-router";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { ModuleGate, Onboarding, Shell, useBooksQuery } from "@/components/books";

export const Route = createFileRoute("/app")({ component: AppLayout });

function AppLayout() {
  const { user, isPending } = useCurrentUserState();
  const books = useBooksQuery();
  if (isPending || (user && books.isLoading)) return <main className="grid min-h-screen place-items-center text-sm text-muted">Opening the books…</main>;
  if (!user) return <RedirectToSignIn />;
  if (!books.data?.ok) return <main className="grid min-h-screen place-items-center px-6 text-sm">{books.data?.error ?? "Could not load the books."}</main>;
  if (!books.data.data.business) return <Onboarding onDone={() => void books.refetch()} />;
  const business = books.data.data.business;
  return (
    <Shell role={business.role} modules={business.modules ?? []} name={business.name}>
      <ModuleGate role={business.role} modules={business.modules ?? []}><Outlet /></ModuleGate>
    </Shell>
  );
}
