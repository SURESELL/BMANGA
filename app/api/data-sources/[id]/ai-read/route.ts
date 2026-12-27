import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataAiReadingDisabledResponse, dataParcoursDisabledResponse, isDataAiReadingEnabled, isDataParcoursEnabled } from "@/lib/data-knowledge";
import { downloadImageBytes } from "@/lib/blob-storage";
import { safeFetchUrl } from "@/lib/ssrf-guard";
import { readSourceContent } from "@/lib/ai-document-reader";
import { checkRateLimit } from "@/lib/rate-limit";

// Chaque lecture déclenche un vrai appel payant à l'API Anthropic (et,
// pour une source de type lien, une requête HTTP sortante réelle). Le
// garde-fou isAiReadThrottled() ci-dessous ne borne que la relecture
// rapprochée d'UNE MÊME source : rien n'empêchait un compte SITE_MANAGER+
// (ou un compte compromis) de créer un grand nombre de sources puis de les
// lire chacune une seule fois, sans aucune limite — un vecteur de déni de
// service financier réel, Bertrand finançant personnellement ces appels.
// Plafond généreux : Bertrand migre des clients existants par lots (des
// dizaines de documents par client), donc borné à l'organisation plutôt
// qu'au compte, pour ne jamais bloquer une migration légitime d'un seul
// client pendant qu'un autre se fait éventuellement abuser.
const AI_READ_ORG_RATE_LIMIT_MAX = 60;
const AI_READ_ORG_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

// Un double-clic ou un rafraîchissement accidentel ne doit pas déclencher
// deux lectures coup sur coup sur la même source (DEC-10, maîtrise des
// coûts). L'ancienne implémentation lisait le dernier AuditLog de lecture
// AVANT l'appel IA, mais n'écrivait le nouveau qu'APRÈS cet appel (lent) —
// plusieurs requêtes concurrentes sur la même source lisaient donc toutes
// la même dernière lecture (déjà périmée ou absente) et passaient toutes
// ce contrôle, déclenchant chacune un appel payant réel — trouvaille Vercel
// "Concurrent AI reads bypass the paid-call throttle" (2026-12-27). Un
// compteur Redis (même store que la limite par organisation ci-dessus)
// s'incrémente atomiquement AU MOMENT du contrôle, avant tout appel lent :
// la première requête concurrente réserve le jeton, toutes les suivantes
// sont immédiatement refusées, sans dépendre de l'écriture d'un AuditLog.
const AI_READ_SOURCE_THROTTLE_MAX = 1;
const AI_READ_SOURCE_THROTTLE_WINDOW_MS = 10_000;

/**
 * Lecture IA d'une source (DEC-10) : produit un DataExtract + des
 * DataProposition en PENDING, origin=AI — jamais de validation automatique.
 * N'agit que sur une source déjà hors quarantaine (CLEARED), exactement
 * comme une saisie manuelle d'extrait (même garde-fou, voir
 * app/api/data-sources/[id]/extracts/route.ts).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();
  if (!isDataAiReadingEnabled()) return dataAiReadingDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "create");
  if (forbidden) return forbidden;

  const orgRateLimit = await checkRateLimit(`ai-read:org:${orgId}`, AI_READ_ORG_RATE_LIMIT_MAX, AI_READ_ORG_RATE_LIMIT_WINDOW_MS);
  if (!orgRateLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de lectures IA pour cette organisation dans la dernière heure : réessayez plus tard." },
      { status: 429 }
    );
  }

  const { id: sourceId } = await params;
  const source = await db.dataSource.findFirst({ where: { id: sourceId, organizationId: orgId } });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (source.deletedAt) return NextResponse.json({ error: "Source invalidée : aucune lecture IA possible." }, { status: 409 });
  if (source.quarantineStatus !== "CLEARED") {
    return NextResponse.json({ error: "Cette source est encore en quarantaine : la quarantaine doit être levée avant toute lecture." }, { status: 409 });
  }

  const sourceRateLimit = await checkRateLimit(`ai-read:source:${source.id}`, AI_READ_SOURCE_THROTTLE_MAX, AI_READ_SOURCE_THROTTLE_WINDOW_MS);
  if (!sourceRateLimit.allowed) {
    return NextResponse.json({ error: "Une lecture IA vient déjà d'être lancée sur cette source : patientez quelques secondes avant de réessayer." }, { status: 429 });
  }

  let bytes: Uint8Array;
  let mimeType: string;
  let label: string;

  if (source.filePathname) {
    const downloaded = await downloadImageBytes(source.filePathname);
    if (!downloaded) {
      return NextResponse.json({ error: "Fichier indisponible dans cet environnement (dépôt simulé, aucun fichier réel stocké)." }, { status: 404 });
    }
    bytes = downloaded.bytes;
    mimeType = source.fileMimeType ?? downloaded.contentType ?? "application/octet-stream";
    label = source.reference;
  } else if (source.url) {
    const fetched = await safeFetchUrl(source.url);
    if (!fetched.ok) return NextResponse.json({ error: fetched.reason }, { status: 422 });
    bytes = fetched.bytes;
    mimeType = fetched.contentType?.split(";")[0]?.trim() || "text/html";
    label = source.url;
  } else {
    return NextResponse.json({ error: "Aucun fichier ni lien à lire sur cette source." }, { status: 400 });
  }

  const outcome = await readSourceContent({ bytes, mimeType, label });
  if (!outcome.ok) return NextResponse.json({ error: outcome.reason }, { status: 422 });

  const { result, model } = outcome;
  const requiresReview = result.rawContent.trim().length === 0;
  const userId = session.user.id!;

  const extract = await db.$transaction(async (tx) => {
    const created = await tx.dataExtract.create({
      data: {
        organizationId: orgId,
        sourceId: source.id,
        rawContent: result.rawContent || undefined,
        readable: !requiresReview,
        requiresReview,
        origin: "AI",
        aiModel: model,
        propositions: {
          create: result.propositions.map((p) => ({
            organizationId: orgId,
            targetField: p.targetField,
            newValue: p.newValue,
            justification: p.justification,
            origin: "AI" as const,
            createdBy: userId,
          })),
        },
      },
      include: { propositions: true },
    });
    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "AI_READ_DATA_SOURCE",
        resource: "DataSource",
        resourceId: source.id,
        details: { extractId: created.id, model, propositionCount: result.propositions.length },
      },
    });
    return created;
  });

  return NextResponse.json(extract, { status: 201 });
}
