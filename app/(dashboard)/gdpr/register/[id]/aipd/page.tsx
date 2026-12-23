import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { AipdEditor } from "./AipdEditor";

export default async function AipdPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const { id } = await params;

  if (!role || !canAccess(role, "gdpr", "view")) notFound();

  const activity = await db.processingActivity.findFirst({
    where: { id, organizationId: orgId },
    include: { aipd: true },
  });
  if (!activity) notFound();

  const canManage = canAccess(role, "gdpr", "update");

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/gdpr/register" className="hover:underline">Registre des traitements</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href={`/gdpr/register/${activity.id}`} className="hover:underline">{activity.name}</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium">AIPD</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">Analyse d&apos;impact (AIPD) — {activity.name}</h1>
      </div>

      <AipdEditor
        processingActivityId={activity.id}
        requiresAipd={activity.requiresAipd}
        aipd={
          activity.aipd
            ? {
                id: activity.aipd.id,
                status: activity.aipd.status,
                necessity: activity.aipd.necessity,
                proportionality: activity.aipd.proportionality,
                risksDescription: activity.aipd.risksDescription,
                mitigationMeasures: activity.aipd.mitigationMeasures,
                residualRisk: activity.aipd.residualRisk,
                validatedAt: activity.aipd.validatedAt?.toISOString() ?? null,
              }
            : null
        }
        canManage={canManage}
      />
    </div>
  );
}
