import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { generateMfaSecret, generateQrCodeDataUrl } from "@/lib/mfa";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * Démarre (ou redémarre) l'enrôlement MFA : génère un nouveau secret TOTP,
 * le stocke en attente (mfaEnabled reste false tant que /enable n'a pas
 * confirmé un code valide) et renvoie de quoi scanner/saisir le secret.
 * Idempotent : un appel répété avant confirmation remplace simplement le
 * secret en attente.
 */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const rl = await checkRateLimit(`mfa-setup:${session.user.id}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  if (user.mfaEnabled) {
    return NextResponse.json({ error: "La double authentification est déjà activée." }, { status: 409 });
  }

  const secret = generateMfaSecret();
  await db.user.update({ where: { id: user.id }, data: { mfaSecret: secret } });

  const qrCodeDataUrl = await generateQrCodeDataUrl(secret, user.email);

  return NextResponse.json({ secret, qrCodeDataUrl });
}
