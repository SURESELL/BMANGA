import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashActivationToken } from "@/lib/activation";
import { hashPassword, isPasswordStrong } from "@/lib/password";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(100),
});

/**
 * Consomme un lien d'activation à usage unique : le nouvel utilisateur
 * définit lui-même son mot de passe. Aucun mot de passe n'a jamais été
 * communiqué avant cet instant (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { token, password } = parsed.data;

  const rl = await checkRateLimit(`activate:${token.slice(0, 16)}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  if (!isPasswordStrong(password)) {
    return NextResponse.json(
      { error: "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre." },
      { status: 400 }
    );
  }

  const tokenHash = hashActivationToken(token);
  const activationToken = await db.activationToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !activationToken ||
    activationToken.usedAt ||
    activationToken.revokedAt ||
    activationToken.expiresAt.getTime() < Date.now() ||
    !activationToken.user.isActive
  ) {
    return NextResponse.json({ error: "Ce lien d'activation est invalide, expiré ou déjà utilisé." }, { status: 400 });
  }

  const passwordHash = await hashPassword(password);

  await db.$transaction([
    db.user.update({
      where: { id: activationToken.userId },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        // Recevoir et cliquer ce lien, propre à cette adresse, prouve que
        // son titulaire la contrôle — condition désormais requise pour
        // recevoir les alertes d'incident critique (voir
        // lib/critical-incident-alert.ts et lib/email-verification.ts).
        emailVerified: new Date(),
      },
    }),
    db.activationToken.update({
      where: { id: activationToken.id },
      data: { usedAt: new Date() },
    }),
    db.auditLog.create({
      data: {
        organizationId: activationToken.user.organizationId,
        userId: activationToken.userId,
        action: "ACCOUNT_ACTIVATED",
        resource: "user",
        resourceId: activationToken.userId,
      },
    }),
  ]);

  return NextResponse.json({ success: true, email: activationToken.user.email });
}
