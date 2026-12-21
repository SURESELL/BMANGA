import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { getUserConsultancyWorkspaceId } from "@/lib/consultant/access";
import {
  createActivationToken,
  generateUncommunicatedPasswordHash,
  sendActivationEmail,
} from "@/lib/activation";

const RENEWAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

const createClientSchema = z.object({
  name: z.string().min(2).max(200),
  siret: z.string().regex(/^\d{14}$/).optional(),
  sector: z.string().optional(),
  adminEmail: z.string().email(),
  adminName: z.string().min(2).max(100).optional(),
  // Mandat (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2) : bornes optionnelles.
  validUntil: z.string().datetime().optional(),
  allowedModules: z.array(z.string()).max(50).optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;

  const workspaceId = await getUserConsultancyWorkspaceId(userId);
  if (!workspaceId) {
    return NextResponse.json({ error: "Aucun espace consultant associé à ce compte." }, { status: 403 });
  }

  // Filtre strictement par la table de liaison — jamais par un organizationId
  // fourni côté client — pour garantir qu'un cabinet ne voit que SES clients
  // dont le mandat est actif et non expiré.
  const access = await db.consultantClientAccess.findMany({
    where: {
      consultancyWorkspaceId: workspaceId,
      status: "ACTIVE",
      OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
    },
    include: {
      organization: {
        select: { id: true, name: true, siret: true, sector: true, createdAt: true },
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  const now = new Date();
  const renewalCutoff = new Date(now.getTime() + RENEWAL_WINDOW_MS);

  // Tableau cabinet avec filtres (§2) : urgences, renouvellements, invitations
  // en attente, dossiers incomplets, dernière revue — calculés par client.
  const clients = await Promise.all(
    access.map(async (a) => {
      const organizationId = a.organization.id;
      const [openIncidentCount, upcomingVerificationCount, expiringCertificateCount, pendingInvitationCount, siteCount, latestDuerp] =
        await Promise.all([
          db.incident.count({
            where: { organizationId, status: { in: ["DECLARED", "UNDER_INVESTIGATION"] } },
          }),
          db.periodicVerification.count({
            where: { organizationId, nextVerificationAt: { lte: renewalCutoff, gte: now } },
          }),
          db.certificate.count({
            where: { expiresAt: { lte: renewalCutoff, gte: now }, user: { organizationId } },
          }),
          db.activationToken.count({
            where: { usedAt: null, revokedAt: null, expiresAt: { gt: now }, user: { organizationId } },
          }),
          db.site.count({ where: { organizationId, deletedAt: null } }),
          db.dUERP.findFirst({
            where: { organizationId },
            orderBy: [{ year: "desc" }, { version: "desc" }],
            select: { validatedAt: true },
          }),
        ]);

      return {
        ...a.organization,
        accessGrantedAt: a.grantedAt,
        validUntil: a.validUntil,
        allowedModules: a.allowedModules,
        openIncidentCount,
        upcomingRenewalCount: upcomingVerificationCount + expiringCertificateCount,
        pendingInvitationCount,
        incomplete: siteCount === 0,
        lastReviewAt: latestDuerp?.validatedAt ?? null,
      };
    })
  );

  return NextResponse.json(clients);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;

  const role = (session.user as { role?: string }).role;
  if (role !== "CONSULTANT" && role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });
  }

  const workspaceId = await getUserConsultancyWorkspaceId(userId);
  if (!workspaceId) {
    return NextResponse.json({ error: "Aucun espace consultant associé à ce compte." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }

  const { name, siret, sector, adminName, validUntil, allowedModules } = parsed.data;
  const adminEmail = parsed.data.adminEmail.toLowerCase().trim();

  const existingUser = await db.user.findUnique({ where: { email: adminEmail } });
  if (existingUser) {
    return NextResponse.json({ error: "Un compte existe déjà avec cet e-mail." }, { status: 409 });
  }

  let slug = slugify(name);
  const existingSlug = await db.organization.findUnique({ where: { slug } });
  if (existingSlug) slug = `${slug}-${Date.now()}`;

  // Lien d'activation à usage unique : aucun mot de passe n'est généré ni
  // transmis. Le mot de passe stocké est aléatoire et jamais communiqué —
  // seul le lien envoyé par e-mail permet au client d'en définir un.
  const passwordHash = await generateUncommunicatedPasswordHash();

  const { organization, adminUser, token } = await db.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: { name, slug, siret, sector },
    });

    await tx.consultantClientAccess.create({
      data: {
        consultancyWorkspaceId: workspaceId,
        organizationId: organization.id,
        grantedByUserId: userId,
        validUntil: validUntil ? new Date(validUntil) : null,
        allowedModules: allowedModules ?? [],
      },
    });

    await tx.subscription.create({
      data: { organizationId: organization.id, plan: "DIAGNOSTIC", status: "FREE" },
    });

    const adminUser = await tx.user.create({
      data: {
        email: adminEmail,
        name: adminName ?? adminEmail.split("@")[0],
        role: "ORG_ADMIN",
        organizationId: organization.id,
        isActive: true,
        passwordHash,
        mustChangePassword: false,
        createdByConsultantId: userId,
      },
    });

    const token = await createActivationToken(tx, adminUser.id);

    await tx.auditLog.create({
      data: {
        organizationId: organization.id,
        userId,
        action: "CONSULTANT_CLIENT_CREATED",
        resource: "organization",
        resourceId: organization.id,
        details: { consultancyWorkspaceId: workspaceId, adminUserId: adminUser.id, adminEmail }, // jamais de mot de passe ni de jeton
      },
    });

    return { organization, adminUser, token };
  });

  const emailResult = await sendActivationEmail(adminUser.email, token, {
    recipientName: adminUser.name ?? undefined,
    orgOrCabinetName: organization.name,
  });

  return NextResponse.json(
    {
      ...organization,
      admin: {
        id: adminUser.id,
        email: adminUser.email,
        invitationSent: emailResult.sent,
        invitationSimulated: emailResult.simulated,
      },
    },
    { status: 201 }
  );
}
