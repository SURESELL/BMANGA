import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getUserConsultancyWorkspaceId } from "@/lib/consultant/access";

const patchAccessSchema = z.object({
  validUntil: z.string().datetime().nullable().optional(),
  allowedModules: z.array(z.string()).max(50).optional(),
  allowedSiteIds: z.array(z.string()).max(200).optional(),
});

/**
 * Modifie le périmètre du mandat (date de fin, modules, sites autorisés) —
 * PREUVIA_360_PROMPT_CLAUDE_CODE.md §2. Ne touche jamais au statut : la
 * révocation reste exclusivement DELETE.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ organizationId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;

  const role = (session.user as { role?: string }).role;
  if (role !== "CONSULTANT" && role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });
  }

  const workspaceId = await getUserConsultancyWorkspaceId(userId);
  if (!workspaceId) {
    return NextResponse.json({ error: "Aucun espace consultant associé à ce compte." }, { status: 403 });
  }

  const { organizationId } = await params;

  const body = await req.json().catch(() => null);
  const parsed = patchAccessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }

  const access = await db.consultantClientAccess.findUnique({
    where: { consultancyWorkspaceId_organizationId: { consultancyWorkspaceId: workspaceId, organizationId } },
  });
  if (!access || access.status === "REVOKED") {
    return NextResponse.json({ error: "Accès introuvable." }, { status: 404 });
  }

  const data: { validUntil?: Date | null; allowedModules?: string[]; allowedSiteIds?: string[] } = {};
  if (parsed.data.validUntil !== undefined) {
    data.validUntil = parsed.data.validUntil ? new Date(parsed.data.validUntil) : null;
  }
  if (parsed.data.allowedModules !== undefined) data.allowedModules = parsed.data.allowedModules;
  if (parsed.data.allowedSiteIds !== undefined) data.allowedSiteIds = parsed.data.allowedSiteIds;

  const updated = await db.consultantClientAccess.update({ where: { id: access.id }, data });

  await db.auditLog.create({
    data: {
      organizationId,
      userId,
      action: "CONSULTANT_ACCESS_SCOPE_UPDATED",
      resource: "consultant_client_access",
      resourceId: access.id,
      details: { consultancyWorkspaceId: workspaceId, validUntil: data.validUntil, allowedModules: data.allowedModules, allowedSiteIds: data.allowedSiteIds },
    },
  });

  return NextResponse.json({
    validUntil: updated.validUntil,
    allowedModules: updated.allowedModules,
    allowedSiteIds: updated.allowedSiteIds,
  });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ organizationId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;

  const role = (session.user as { role?: string }).role;
  if (role !== "CONSULTANT" && role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });
  }

  const workspaceId = await getUserConsultancyWorkspaceId(userId);
  if (!workspaceId) {
    return NextResponse.json({ error: "Aucun espace consultant associé à ce compte." }, { status: 403 });
  }

  const { organizationId } = await params;

  const access = await db.consultantClientAccess.findUnique({
    where: { consultancyWorkspaceId_organizationId: { consultancyWorkspaceId: workspaceId, organizationId } },
  });

  if (!access || access.status === "REVOKED") {
    return NextResponse.json({ error: "Accès introuvable." }, { status: 404 });
  }

  await db.consultantClientAccess.update({
    where: { id: access.id },
    data: { status: "REVOKED", revokedByUserId: userId, revokedAt: new Date() },
  });

  await db.auditLog.create({
    data: {
      organizationId,
      userId,
      action: "CONSULTANT_ACCESS_REVOKED",
      resource: "consultant_client_access",
      resourceId: access.id,
      details: { consultancyWorkspaceId: workspaceId },
    },
  });

  return NextResponse.json({ success: true });
}
