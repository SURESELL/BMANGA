import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { verifyTotpCode, consumeBackupCode, generateBackupCodes, hashBackupCode } from "@/lib/mfa";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({ password: z.string().min(1), code: z.string().trim().min(6) });

/**
 * Régénère la liste des codes de secours (ex : perdus, ou tous consommés).
 * Invalide immédiatement les anciens codes. Mêmes exigences de preuve que
 * la désactivation : mot de passe + code valide.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const rl = await checkRateLimit(`mfa-backup-regen:${session.user.id}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user || !user.passwordHash) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  if (!user.mfaEnabled || !user.mfaSecret) {
    return NextResponse.json({ error: "La double authentification n'est pas activée." }, { status: 409 });
  }

  const passwordValid = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!passwordValid) return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 400 });

  const codeValid = verifyTotpCode(user.mfaSecret, parsed.data.code) || consumeBackupCode(user.mfaBackupCodes, parsed.data.code) !== null;
  if (!codeValid) return NextResponse.json({ error: "Code de vérification incorrect." }, { status: 400 });

  const backupCodes = generateBackupCodes();
  await db.user.update({ where: { id: user.id }, data: { mfaBackupCodes: backupCodes.map(hashBackupCode) } });
  await db.auditLog.create({
    data: { organizationId: user.organizationId, userId: user.id, action: "MFA_BACKUP_CODES_REGENERATED", resource: "user", resourceId: user.id },
  });

  return NextResponse.json({ backupCodes });
}
