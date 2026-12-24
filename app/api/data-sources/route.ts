import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { computeSourceFingerprint, dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";

const CreateDataSourceSchema = z.object({
  origin: z.enum(["INTERNAL", "EXTERNAL", "WEB"]),
  reference: z.string().min(2).max(300),
  url: z.string().url().max(2000).optional(),
  licence: z.string().max(200).optional(),
  perimeter: z.string().max(200).optional(),
});

export async function GET() {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "view");
  if (forbidden) return forbidden;

  const sources = await db.dataSource.findMany({
    where: { organizationId: orgId },
    include: { _count: { select: { extracts: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(sources);
}

export async function POST(req: NextRequest) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateDataSourceSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { origin, reference, url, licence, perimeter } = parsed.data;
  const fingerprint = computeSourceFingerprint(origin, reference, url);
  const userId = (session.user as { id?: string }).id;
  const now = new Date();

  try {
    const source = await db.dataSource.create({
      data: {
        organizationId: orgId,
        origin,
        reference,
        url,
        licence,
        perimeter,
        fingerprint,
        // Le dépôt déclaré vaut capture initiale (P0 : aucun fournisseur
        // qualifié n'est activé pour aller chercher la source lui-même).
        lastFetchedAt: now,
        lastSuccessAt: now,
        createdBy: userId,
      },
    });

    await db.auditLog.create({
      data: {
        userId: session.user.id!,
        action: "CREATE_DATA_SOURCE",
        resource: "DataSource",
        resourceId: source.id,
        organizationId: orgId,
      },
    });

    return NextResponse.json(source, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Cette source a déjà été déposée pour cette organisation." }, { status: 409 });
    }
    throw error;
  }
}
