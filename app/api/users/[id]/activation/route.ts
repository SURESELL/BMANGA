import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { getUserConsultancyWorkspaceId, hasActiveClientAccess } from "@/lib/consultant/access";
import { reissueActivationToken, revokeActivationToken, sendActivationEmail } from "@/lib/activation";
import type { UserRole } from "@/types";

/**
 * Renvoi (POST) ou révocation manuelle (DELETE) d'un lien d'activation non
 * consommé (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2). Autorisé pour un
 * ORG_ADMIN de la même organisation, ou un consultant ayant un accès actif
 * à cette organisation cliente, ou SUPER_ADMIN.
 */
async function assertCanManage(sessionUserId: string, role: UserRole | undefined, targetOrgId: string | null): Promise<boolean> {
  if (role === "SUPER_ADMIN") return true;
  if (!targetOrgId) return false;

  const sessionUser = await db.user.findUnique({ where: { id: sessionUserId }, select: { organizationId: true } });
  if (sessionUser?.organizationId === targetOrgId && role === "ORG_ADMIN") return true;

  if (role === "CONSULTANT") {
    const workspaceId = await getUserConsultancyWorkspaceId(sessionUserId);
    if (workspaceId && (await hasActiveClientAccess(workspaceId, targetOrgId))) return true;
  }

  return false;
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "users", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const targetUser = await db.user.findUnique({ where: { id }, select: { id: true, email: true, name: true, organizationId: true, isActive: true } });
  if (!targetUser) return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });

  const role = (session.user as { role?: UserRole }).role;
  const allowed = await assertCanManage(session.user.id, role, targetUser.organizationId);
  if (!allowed) return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });

  const token = await reissueActivationToken(targetUser.id);
  const emailResult = await sendActivationEmail(targetUser.email, token, { recipientName: targetUser.name ?? undefined });

  await db.auditLog.create({
    data: {
      userId: session.user.id,
      action: "ACTIVATION_LINK_REISSUED",
      resource: "user",
      resourceId: targetUser.id,
      organizationId: targetUser.organizationId,
    },
  });

  return NextResponse.json({ invitationSent: emailResult.sent, invitationSimulated: emailResult.simulated });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "users", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const targetUser = await db.user.findUnique({ where: { id }, select: { id: true, organizationId: true } });
  if (!targetUser) return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });

  const role = (session.user as { role?: UserRole }).role;
  const allowed = await assertCanManage(session.user.id, role, targetUser.organizationId);
  if (!allowed) return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });

  const revokedCount = await revokeActivationToken(targetUser.id);

  await db.auditLog.create({
    data: {
      userId: session.user.id,
      action: "ACTIVATION_LINK_REVOKED",
      resource: "user",
      resourceId: targetUser.id,
      organizationId: targetUser.organizationId,
      details: { revokedCount },
    },
  });

  return NextResponse.json({ revokedCount });
}
