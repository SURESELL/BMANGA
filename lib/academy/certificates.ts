import { randomUUID } from "crypto";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { uploadImage, downloadImageBytes } from "@/lib/blob-storage";
import type { CertificateFamily, CertificateSignatureAsset } from "@prisma/client";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

interface IssueParams {
  enrollmentId: string;
  family: CertificateFamily;
  scopeKey: string; // "" pour un certificat de niveau formation, moduleId pour un module
  title: string;
  score?: number | null;
}

/**
 * Émission ou mise en file d'attente d'un certificat
 * (PREUVIA_Claude_Code_5_0.md §4 : "aucune émission réelle sans identité et
 * signature activées", "jamais réémettre via un téléchargement"). La
 * contrainte unique (enrollmentId, family, scopeKey) garantit qu'un seul
 * certificat existe par portée ; cette fonction est donc sûre à rappeler
 * plusieurs fois pour le même événement de complétion — un certificat déjà
 * ISSUED, REVOKED ou SUPERSEDED n'est jamais touché à nouveau.
 */
export async function issueOrQueueCertificate(params: IssueParams) {
  const { enrollmentId, family, scopeKey, title, score } = params;

  const enrollment = await db.trainingEnrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: {
      user: { select: { id: true, name: true } },
      course: { select: { organizationId: true } },
    },
  });
  const orgId = enrollment.course.organizationId;

  const existing = await db.certificate.findUnique({
    where: { enrollmentId_family_scopeKey: { enrollmentId, family, scopeKey } },
  });
  if (existing && existing.status !== "QUEUED_MISSING_SIGNATURE") return existing;

  const signatureAsset = orgId
    ? await db.certificateSignatureAsset.findFirst({ where: { organizationId: orgId, isActive: true } })
    : null;

  const certRow =
    existing ??
    (await db.certificate.create({
      data: {
        userId: enrollment.userId,
        enrollmentId,
        family,
        scopeKey,
        title,
        score: score ?? null,
        status: "QUEUED_MISSING_SIGNATURE",
        verifyCode: randomUUID(),
      },
    }));

  if (!signatureAsset) return certRow; // reste en file d'attente tant qu'aucune signature active n'existe

  const pdfBuffer = await renderCertificatePdf({
    holderName: enrollment.user.name ?? "—",
    title,
    issuedAt: new Date(),
    verifyCode: certRow.verifyCode,
    score: score ?? null,
    signatureAsset,
  });

  const pathname = `certificates/${orgId}/${certRow.id}/${randomUUID()}.pdf`;
  const { pathname: storedPathname } = await uploadImage(
    new Blob([new Uint8Array(pdfBuffer)], { type: "application/pdf" }),
    pathname
  );

  return db.certificate.update({
    where: { id: certRow.id },
    data: { status: "ISSUED", pdfUrl: storedPathname, issuedAt: new Date(), signatureAssetId: signatureAsset.id },
  });
}

interface RenderParams {
  holderName: string;
  title: string;
  issuedAt: Date;
  verifyCode: string;
  score: number | null;
  signatureAsset: CertificateSignatureAsset;
}

async function renderCertificatePdf(params: RenderParams): Promise<Buffer> {
  const { holderName, title, issuedAt, verifyCode, score, signatureAsset } = params;

  const verifyUrl = `${APP_URL}/verify/${verifyCode}`;
  const qrPngBuffer = await QRCode.toBuffer(verifyUrl, { type: "png", margin: 1, width: 160 });

  const signatureBytes = await downloadImageBytes(signatureAsset.signatureFileUrl);
  const stampBytes = signatureAsset.stampFileUrl ? await downloadImageBytes(signatureAsset.stampFileUrl) : null;

  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 50 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  doc.rect(20, 20, doc.page.width - 40, doc.page.height - 40).lineWidth(2).strokeColor("#145B8C").stroke();

  doc.fontSize(10).fillColor("#6B7280").text("PREUVIA ACADEMY", 0, 60, { align: "center" });
  doc.fontSize(28).fillColor("#111827").text("Certificat de formation", 0, 85, { align: "center" });

  doc.fontSize(12).fillColor("#6B7280").text("Délivré à", 0, 150, { align: "center" });
  doc.fontSize(22).fillColor("#145B8C").text(holderName, 0, 170, { align: "center" });

  doc.fontSize(12).fillColor("#6B7280").text("pour la formation", 0, 215, { align: "center" });
  doc.fontSize(16).fillColor("#111827").text(title, 80, 235, { align: "center", width: doc.page.width - 160 });

  if (score != null) {
    doc.fontSize(11).fillColor("#6B7280").text(`Score obtenu : ${Math.round(score)} %`, 0, 285, { align: "center" });
  }

  doc.fontSize(10).fillColor("#9CA3AF").text(`Délivré le ${issuedAt.toLocaleDateString("fr-FR")}`, 0, 310, { align: "center" });

  const bottomY = doc.page.height - 140;
  if (signatureBytes) {
    doc.image(Buffer.from(signatureBytes.bytes), 90, bottomY, { width: 130, height: 50, fit: [130, 50] });
  }
  doc.fontSize(9).fillColor("#374151").text(signatureAsset.signatoryName, 90, bottomY + 55, { width: 130, align: "center" });
  if (signatureAsset.signatoryTitle) {
    doc.fontSize(8).fillColor("#9CA3AF").text(signatureAsset.signatoryTitle, 90, bottomY + 67, { width: 130, align: "center" });
  }

  if (stampBytes) {
    doc.image(Buffer.from(stampBytes.bytes), doc.page.width - 230, bottomY, { width: 70, height: 70, fit: [70, 70] });
  }

  doc.image(qrPngBuffer, doc.page.width - 130, bottomY, { width: 70, height: 70 });
  doc.fontSize(7).fillColor("#9CA3AF").text(`Vérifier : ${verifyUrl}`, doc.page.width - 230, bottomY + 73, { width: 170, align: "center" });

  doc.end();
  return done;
}
