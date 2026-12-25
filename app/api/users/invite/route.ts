import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { checkUserLimit } from "@/lib/billing/entitlements";
import { createActivationToken, generateUncommunicatedPasswordHash, sendActivationEmail } from "@/lib/activation";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const InviteSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(100).optional(),
  role: z.enum(["VIEWER", "LEARNER", "EMPLOYEE", "TRAINER", "AUDITOR", "CONSULTANT", "SITE_MANAGER", "ORG_ADMIN"]),
  confirmed: z.literal(true),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "users", "create");
  if (forbidden) return forbidden;

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { email: rawEmail, name, role } = parsed.data;
  const email = rawEmail.toLowerCase().trim();

  const limitCheck = await checkUserLimit(orgId);
  if (!limitCheck.allowed) {
    return NextResponse.json(
      { error: `Limite d'utilisateurs atteinte pour votre offre (${limitCheck.limit} maximum). Passez à une offre supérieure pour en inviter d'autres.` },
      { status: 403 }
    );
  }

  // Check for existing user in org
  const existing = await db.user.findFirst({ where: { email, organizationId: orgId, deletedAt: null } });
  if (existing) return NextResponse.json({ error: "Cet utilisateur est déjà dans l'organisation." }, { status: 409 });

  // L'e-mail est unique globalement (un compte = une organisation) : sans ce
  // contrôle, inviter un e-mail déjà pris par une AUTRE organisation
  // passerait le contrôle ci-dessus (qui ne regarde que cette organisation)
  // puis ferait planter la création plus bas sur la contrainte d'unicité.
  const existingElsewhere = await db.user.findUnique({ where: { email } });
  if (existingElsewhere) return NextResponse.json({ error: "Un compte existe déjà avec cet e-mail." }, { status: 409 });

  // Lien d'activation à usage unique : aucun mot de passe n'est généré ni
  // transmis (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2). Le mot de passe stocké
  // est aléatoire et jamais communiqué — seul le lien envoyé par e-mail
  // permet à l'utilisateur d'en définir un.
  const passwordHash = await generateUncommunicatedPasswordHash();

  const { user, token } = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        name: name ?? email.split("@")[0],
        role,
        organizationId: orgId,
        isActive: true,
        passwordHash,
        mustChangePassword: false,
      },
    });

    const token = await createActivationToken(tx, user.id);

    await tx.auditLog.create({
      data: {
        userId: session.user!.id,
        action: "INVITE_USER",
        resource: "User",
        resourceId: user.id,
        organizationId: orgId,
        details: { email, role }, // jamais de mot de passe ni de jeton
      },
    });

    return { user, token };
  });

  const emailResult = await sendActivationEmail(user.email, token, { recipientName: user.name ?? undefined });

  return NextResponse.json(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      invitationSent: emailResult.sent,
      invitationSimulated: emailResult.simulated,
    },
    { status: 201 }
  );
}
