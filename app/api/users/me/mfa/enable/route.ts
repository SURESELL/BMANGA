import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { verifyTotpCode, generateBackupCodes, hashBackupCode } from "@/lib/mfa";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({ code: z.string().trim().regex(/^\d{6}$/) });

/**
 * Confirme l'enrôlement démarré par /setup : vérifie que l'utilisateur a bien
 * configuré son application d'authentification (un code valide prouve que le
 * secret a été correctement transmis), puis active la MFA et génère les
 * codes de secours — affichés une seule fois, jamais stockés en clair.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const rl = await checkRateLimit(`mfa-enable:${session.user.id}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Code invalide." }, { status: 400 });

  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  if (user.mfaEnabled) {
    return NextResponse.json({ error: "La double authentification est déjà activée." }, { status: 409 });
  }
  if (!user.mfaSecret) {
    return NextResponse.json({ error: "Aucun enrôlement en cours. Démarrez depuis le début." }, { status: 400 });
  }

  if (!verifyTotpCode(user.mfaSecret, parsed.data.code)) {
    return NextResponse.json({ error: "Code incorrect." }, { status: 400 });
  }

  const backupCodes = generateBackupCodes();
  await db.user.update({
    where: { id: user.id },
    data: { mfaEnabled: true, mfaBackupCodes: backupCodes.map(hashBackupCode) },
  });
  await db.auditLog.create({
    data: { organizationId: user.organizationId, userId: user.id, action: "MFA_ENABLED", resource: "user", resourceId: user.id },
  });

  return NextResponse.json({ backupCodes });
}
