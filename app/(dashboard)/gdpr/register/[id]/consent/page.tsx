import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { ConsentVersionsPanel } from "./ConsentVersionsPanel";

export default async function ConsentPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const userId = (session.user as { id?: string })?.id;
  const { id } = await params;

  if (!role || !canAccess(role, "gdpr", "view")) notFound();

  const activity = await db.processingActivity.findFirst({ where: { id, organizationId: orgId } });
  if (!activity) notFound();

  const canManage = canAccess(role, "gdpr", "update");

  const versions = await db.consentVersion.findMany({
    where: { processingActivityId: id },
    orderBy: { version: "desc" },
    include: {
      _count: { select: { consentRecords: true } },
      consentRecords: userId ? { where: { userId } } : false,
    },
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/gdpr/register" className="hover:underline">Registre des traitements</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href={`/gdpr/register/${activity.id}`} className="hover:underline">{activity.name}</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium">Consentement</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">Consentement versionné — {activity.name}</h1>
      </div>

      <ConsentVersionsPanel
        processingActivityId={activity.id}
        canManage={canManage}
        versions={versions.map((v) => ({
          id: v.id,
          version: v.version,
          title: v.title,
          content: v.content,
          publishedAt: v.publishedAt.toISOString(),
          supersededAt: v.supersededAt?.toISOString() ?? null,
          recordCount: v._count.consentRecords,
          myConsent:
            v.consentRecords.length > 0 && !v.consentRecords[0].revokedAt
              ? v.consentRecords[0].givenAt.toISOString()
              : null,
        }))}
      />
    </div>
  );
}
