import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { downloadImage } from "@/lib/blob-storage";

/**
 * Téléchargement du PDF d'un certificat par son titulaire. Même principe
 * que les autres fichiers privés (documents, sources DATA) : le chemin de
 * blob est stocké en base, jamais exposé publiquement — la lecture passe
 * toujours par cette route authentifiée. Un téléchargement ne régénère ni
 * ne réémet jamais le certificat (voir lib/academy/certificates.ts).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { id } = await params;
  const userId = session.user.id!;

  const certificate = await db.certificate.findFirst({ where: { id, userId }, select: { pdfUrl: true, status: true } });
  if (!certificate || certificate.status !== "ISSUED" || !certificate.pdfUrl) {
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  }

  const result = await downloadImage(certificate.pdfUrl);
  if (!result) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

  return new NextResponse(result.stream, {
    headers: { "Content-Type": result.contentType ?? "application/pdf", "Content-Disposition": "attachment; filename=\"certificat.pdf\"" },
  });
}
