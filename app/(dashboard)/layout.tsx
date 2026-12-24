import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { DashboardSidebar } from "@/components/layout/sidebar";
import { DashboardHeader } from "@/components/layout/header";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  // /api/auth/revoked-logout plutôt qu'un simple redirect("/login") : le
  // cookie de jeton n'est jamais effacé par un Server Component (seul un
  // Route Handler le peut), et le middleware Edge Runtime ne revérifie
  // jamais la session contre la base (voir lib/auth.config.ts) — sans vider
  // réellement le cookie, il continuerait de croire la session valide et
  // renverrait aussitôt /login vers /dashboard, provoquant une boucle de
  // redirection infinie pour un compte désactivé/supprimé.
  if (!session?.user) redirect("/api/auth/revoked-logout");

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <DashboardSidebar role={(session.user as { role?: string }).role} />
      <div className="flex-1 flex flex-col overflow-hidden">
        <DashboardHeader user={session.user} />
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
