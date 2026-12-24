import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";

const CreateDataExtractSchema = z.object({
  page: z.string().max(50).optional(),
  article: z.string().max(100).optional(),
  language: z.string().max(10).optional(),
  unit: z.string().max(50).optional(),
  uncertainty: z.string().max(500).optional(),
  rightsInherited: z.boolean().optional(),
  // DATA-01 : conservé tel quel, jamais interprété comme une instruction —
  // aucun code de ce parcours n'exécute ni ne parse ce champ.
  rawContent: z.string().max(20000).optional(),
  // DATA-06 : à false si l'OCR/l'extraction a échoué -> revue obligatoire.
  readable: z.boolean().optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "create");
  if (forbidden) return forbidden;

  const { id: sourceId } = await params;

  const source = await db.dataSource.findFirst({ where: { id: sourceId, organizationId: orgId } });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (source.deletedAt) return NextResponse.json({ error: "Source invalidée : aucun nouvel extrait possible." }, { status: 409 });
  if (source.quarantineStatus !== "CLEARED") {
    return NextResponse.json({ error: "Cette source est encore en quarantaine : la quarantaine doit être levée avant tout extrait." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateDataExtractSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const readable = parsed.data.readable ?? true;

  const extract = await db.dataExtract.create({
    data: {
      organizationId: orgId,
      sourceId,
      page: parsed.data.page,
      article: parsed.data.article,
      language: parsed.data.language ?? "fr",
      unit: parsed.data.unit,
      uncertainty: parsed.data.uncertainty,
      rightsInherited: parsed.data.rightsInherited ?? true,
      rawContent: parsed.data.rawContent,
      readable,
      requiresReview: !readable,
    },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: "CREATE_DATA_EXTRACT",
      resource: "DataExtract",
      resourceId: extract.id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(extract, { status: 201 });
}
