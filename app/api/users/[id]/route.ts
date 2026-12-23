import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { deleteOrganizationUser } from "@/lib/users";
import type { UserRole } from "@/types";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "users", "delete");
  if (forbidden) return forbidden;

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const result = await deleteOrganizationUser(session.user.id, id, orgId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({ message: "Utilisateur supprimé." });
}
