import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { downloadImage } from "@/lib/blob-storage";

/**
 * Téléchargement public du PDF d'un certificat à partir de son code de
 * vérification — même principe de divulgation minimale que
 * app/verify/[code]/page.tsx : le code (cuid aléatoire) protège déjà contre
 * l'énumération, sans authentification requise (un tiers qui scanne le QR
 * code n'a pas de compte PREUVIA).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  const certificate = await db.certificate.findUnique({ where: { verifyCode: code }, select: { pdfUrl: true, status: true } });
  if (!certificate || certificate.status !== "ISSUED" || !certificate.pdfUrl) {
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  }

  const result = await downloadImage(certificate.pdfUrl);
  if (!result) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

  return new NextResponse(result.stream, {
    headers: { "Content-Type": result.contentType ?? "application/pdf", "Content-Disposition": "attachment; filename=\"certificat.pdf\"" },
  });
}
