import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const users = await db.user.findMany({
    where: { organizationId: orgId, isActive: true, deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      activationTokens: {
        where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
        take: 1,
      },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(
    users.map(({ activationTokens, ...u }) => ({ ...u, pendingActivation: activationTokens.length > 0 }))
  );
}
