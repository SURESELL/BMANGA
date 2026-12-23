import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { ProcessingActivityEditor } from "./ProcessingActivityEditor";

export default async function ProcessingActivityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const { id } = await params;

  if (!role || !canAccess(role, "gdpr", "view")) notFound();

  const activity = await db.processingActivity.findFirst({ where: { id, organizationId: orgId } });
  if (!activity) notFound();

  const canManage = canAccess(role, "gdpr", "update");

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/gdpr/register" className="hover:underline">Registre des traitements</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium">{activity.name}</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">{activity.name}</h1>
      </div>

      <ProcessingActivityEditor
        activity={{
          id: activity.id,
          name: activity.name,
          purpose: activity.purpose,
          legalBasis: activity.legalBasis,
          dataSubjectCategories: activity.dataSubjectCategories,
          dataCategories: activity.dataCategories,
          recipients: activity.recipients,
          retentionPeriod: activity.retentionPeriod,
          securityMeasures: activity.securityMeasures,
          crossBorderTransfer: activity.crossBorderTransfer,
          transferCountries: activity.transferCountries,
          transferSafeguards: activity.transferSafeguards,
          requiresAipd: activity.requiresAipd,
          status: activity.status,
          activatedAt: activity.activatedAt?.toISOString() ?? null,
          archivedAt: activity.archivedAt?.toISOString() ?? null,
          reviewedAt: activity.reviewedAt?.toISOString() ?? null,
        }}
        canManage={canManage}
      />

      <div className="flex gap-3 text-sm">
        <Link href={`/gdpr/register/${activity.id}/aipd`} className="text-blue-600 hover:underline font-medium">
          Analyse d&apos;impact (AIPD) →
        </Link>
        <Link href={`/gdpr/register/${activity.id}/consent`} className="text-blue-600 hover:underline font-medium">
          Consentement versionné →
        </Link>
      </div>
    </div>
  );
}
