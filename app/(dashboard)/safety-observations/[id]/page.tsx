import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { ObservationReview } from "./ObservationReview";

export default async function SafetyObservationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const { id } = await params;

  if (!role || !canAccess(role, "safety_observations", "view")) notFound();

  const observation = await db.safetyObservation.findFirst({
    where: { id, organizationId: orgId },
    include: { reportedBy: { select: { name: true, email: true } }, reviewedBy: { select: { name: true, email: true } } },
  });
  if (!observation) notFound();

  const canManage = canAccess(role, "safety_observations", "update");

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/safety-observations" className="hover:underline">Remontées terrain</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium">Remontée</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">{observation.description}</h1>
        <p className="text-sm text-gray-500 mt-1">
          Signalé par {observation.anonymous ? "une personne anonyme" : observation.reportedBy?.name ?? observation.reportedBy?.email ?? "un collaborateur"}
          {observation.location && ` — ${observation.location}`}
        </p>
      </div>

      <ObservationReview
        observation={{
          id: observation.id,
          status: observation.status,
          category: observation.category,
          reviewComment: observation.reviewComment,
          escalatedIncidentId: observation.escalatedIncidentId,
          reviewedBy: observation.reviewedBy ?? null,
          createdAt: observation.createdAt.toISOString(),
        }}
        canManage={canManage}
      />
    </div>
  );
}
