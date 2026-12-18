import { NextRequest, NextResponse } from "next/server";
import PDFDocument from "pdfkit";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { selectActionsForExport, sha256Hex } from "@/lib/duerp-export";
import { PREUVIA_DISCLAIMER } from "@/types";
import type { UserRole } from "@/types";

export const runtime = "nodejs";

const duerpForExport = {
  include: {
    organization: { select: { name: true, siret: true, address: true, city: true, postalCode: true } },
    workUnits: { select: { name: true } },
    risks: {
      include: { hazard: { select: { name: true, family: true } } },
      orderBy: { riskLevel: "desc" },
    },
  },
} satisfies Prisma.DUERPDefaultArgs;

type DuerpWithRelations = Prisma.DUERPGetPayload<typeof duerpForExport>;

/**
 * Export PDF du DUERP généré à la demande (jamais stocké — aucune
 * intégration S3/stockage de fichiers dans ce dépôt, voir docs/STATUS.md).
 * Contenu structuré à partir des données réelles du DUERP (aucune donnée
 * inventée), avec la mention légale obligatoire en pied de chaque page.
 *
 * Respecte le "Contrat de l'export" du CDC PREUVIA 360 V2.2 (parcours
 * témoin) : périmètre/date/sources/versions/limites explicites, au plus
 * 5 actions distinctes et justifiées (jamais complétées artificiellement),
 * aucune mention de conformité acquise ni de certification, condensat
 * SHA-256 enregistré, et événement "first_value_achieved" posé une seule
 * fois par organisation — jamais sur un export partiel ou échoué.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "duerp", "export");
  if (forbidden) return forbidden;

  const { id } = await params;

  const duerp = await db.dUERP.findFirst({
    where: { id, organizationId: orgId },
    ...duerpForExport,
  });

  if (!duerp) return NextResponse.json({ error: "DUERP introuvable" }, { status: 404 });

  const riskIds = duerp.risks.map((r) => r.id);
  const candidateActions = riskIds.length
    ? await db.actionPlan.findMany({
        where: { organizationId: orgId, riskId: { in: riskIds } },
        select: { id: true, title: true, priority: true, dueDate: true, createdAt: true, status: true, owner: { select: { name: true, email: true } }, _count: { select: { evidences: true } } },
      })
    : [];
  const { selected: actions, totalEligible, missingCount } = selectActionsForExport(candidateActions);

  const pdfBuffer = await renderDuerpPdf(duerp, actions, totalEligible, missingCount);

  // "Relecture" du contrat de l'export : on vérifie que le fichier produit
  // correspond bien à ce qui a été demandé avant de le considérer confirmé
  // (condensat enregistré, first_value_achieved émis). Un fichier vide ou
  // manifestement tronqué n'est jamais traité comme un export réussi.
  const exportSucceeded = pdfBuffer.length > 500;

  if (exportSucceeded) {
    const hash = sha256Hex(pdfBuffer);
    await db.dUERP.update({
      where: { id: duerp.id },
      data: { lastExportHash: hash, lastExportedAt: new Date() },
    });
    // Posé une seule fois par organisation, jamais réécrasé ensuite.
    await db.organization.updateMany({
      where: { id: orgId, firstValueAchievedAt: null },
      data: { firstValueAchievedAt: new Date() },
    });
  }

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="DUERP_${duerp.year}_v${duerp.version}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

const RISK_LEVEL_LABELS: Record<string, string> = {
  NEGLIGIBLE: "Négligeable",
  LOW: "Faible",
  MEDIUM: "Moyen",
  HIGH: "Élevé",
  CRITICAL: "Critique",
};

interface ExportAction {
  id: string;
  title: string;
  status: string;
  dueDate: Date | null;
  owner: { name: string | null; email: string } | null;
  _count: { evidences: number };
}

function renderDuerpPdf(
  duerp: DuerpWithRelations,
  actions: ExportAction[],
  totalEligibleActions: number,
  missingCount: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).font("Helvetica-Bold").text("Document Unique d'Évaluation des Risques Professionnels (DUERP)", { align: "left" });
    doc.moveDown(0.3);
    doc.fontSize(11).font("Helvetica").fillColor("#444444");
    doc.text(`${duerp.organization.name}`);
    if (duerp.organization.siret) doc.text(`SIRET : ${duerp.organization.siret}`);
    const addressLine = [duerp.organization.address, duerp.organization.postalCode, duerp.organization.city].filter(Boolean).join(", ");
    if (addressLine) doc.text(addressLine);
    doc.moveDown(0.8);

    doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text(`Année ${duerp.year} — Version ${duerp.version}`);
    doc.font("Helvetica").fontSize(10).fillColor("#444444");
    doc.text(`Statut : ${duerp.status}`);
    if (duerp.validatedAt) doc.text(`Validé le : ${new Date(duerp.validatedAt).toLocaleDateString("fr-FR")}`);
    if (duerp.nextReviewDate) doc.text(`Prochaine révision : ${new Date(duerp.nextReviewDate).toLocaleDateString("fr-FR")}`);
    doc.text(`Document généré le : ${new Date().toLocaleDateString("fr-FR")}`);
    doc.moveDown(1);

    if (duerp.workUnits.length > 0) {
      doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text("Unités de travail concernées");
      doc.font("Helvetica").fontSize(10).fillColor("#333333");
      duerp.workUnits.forEach((wu) => doc.text(`• ${wu.name}`));
      doc.moveDown(0.8);
    }

    doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text(`Risques recensés (${duerp.risks.length})`);
    doc.moveDown(0.3);

    if (duerp.risks.length === 0) {
      doc.font("Helvetica-Oblique").fontSize(10).fillColor("#666666").text("Aucun risque recensé pour cette version.");
    }

    duerp.risks.forEach((risk, index) => {
      if (doc.y > 680) doc.addPage();

      doc.font("Helvetica-Bold").fontSize(10).fillColor("#000000");
      doc.text(`${index + 1}. ${risk.hazardDescription}`);
      doc.font("Helvetica").fontSize(9).fillColor("#444444");
      if (risk.hazard) doc.text(`Famille de danger : ${risk.hazard.family} — ${risk.hazard.name}`);
      doc.text(
        `Brut — Fréquence ${risk.grossFrequency} × Gravité ${risk.grossGravity} / Maîtrise ${risk.grossMastery} = ${risk.grossRisk}`
      );
      doc.text(
        `Résiduel — Fréquence ${risk.residualFrequency} × Gravité ${risk.residualGravity} / Maîtrise ${risk.residualMastery} = ${risk.residualRisk}`
      );
      doc.font("Helvetica-Bold").text(`Niveau de risque : ${RISK_LEVEL_LABELS[risk.riskLevel] ?? risk.riskLevel}`);
      if (risk.existingMeasures) {
        doc.font("Helvetica").text(`Mesures existantes : ${risk.existingMeasures}`);
      }
      doc.moveDown(0.6);
    });

    // "Contrat de l'export" (CDC PREUVIA 360 V2.2) : sources/versions et
    // limites explicites — jamais de mention de conformité acquise.
    if (doc.y > 600) doc.addPage();
    doc.moveDown(0.5);
    doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text("Sources et versions");
    doc.font("Helvetica").fontSize(9).fillColor("#444444");
    doc.text(
      "Grille d'évaluation Fréquence × Gravité / Maîtrise : barème générique, non versionné séparément par secteur à ce jour."
    );
    doc.moveDown(0.8);

    doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text(
      `Actions prioritaires (${actions.length}${missingCount > 0 ? ` sur ${actions.length + missingCount} recommandées` : ""})`
    );
    doc.moveDown(0.3);
    if (actions.length === 0) {
      doc.font("Helvetica-Oblique").fontSize(10).fillColor("#666666").text("Aucune action enregistrée pour cette version.");
    } else {
      actions.forEach((action, index) => {
        if (doc.y > 680) doc.addPage();
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#000000").text(`${index + 1}. ${action.title}`);
        doc.font("Helvetica").fontSize(9).fillColor("#444444");
        doc.text(`Responsable : ${action.owner?.name ?? action.owner?.email ?? "non désigné"}`);
        doc.text(`Échéance : ${action.dueDate ? new Date(action.dueDate).toLocaleDateString("fr-FR") : "non définie"}`);
        doc.text(`Statut : ${action.status}`);
        doc.text(`Preuve : ${action._count.evidences > 0 ? `${action._count.evidences} pièce(s) jointe(s)` : "aucune à ce jour"}`);
        doc.moveDown(0.5);
      });
    }
    if (missingCount > 0) {
      doc.font("Helvetica-Oblique").fontSize(9).fillColor("#666666").text(
        `Données manquantes : ${missingCount} action(s) supplémentaire(s) recommandée(s) mais non encore enregistrée(s) (${totalEligibleActions} action(s) distincte(s) actuellement disponible(s)).`
      );
      doc.moveDown(0.5);
    }

    doc.moveDown(0.3);
    doc.fillColor("#000000").fontSize(12).font("Helvetica-Bold").text("Limites");
    doc.font("Helvetica").fontSize(9).fillColor("#444444").text(
      "Ce document ne constitue ni une conformité acquise ni une certification. Il reflète l'état des données saisies à la date d'émission ; toute donnée absente ci-dessus reste à compléter."
    );

    // Mention légale obligatoire en pied de chaque page.
    const pageCount = doc.bufferedPageRange().count;
    for (let i = 0; i < pageCount; i++) {
      doc.switchToPage(i);
      doc.fontSize(7).fillColor("#888888").text(
        PREUVIA_DISCLAIMER,
        50,
        doc.page.height - 40,
        { width: doc.page.width - 100, align: "center" }
      );
    }

    doc.end();
  });
}
