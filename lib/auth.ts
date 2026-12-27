import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { z } from "zod";
import { db } from "@/lib/db";
import { isUserAllowedToSignIn } from "@/lib/account-status";
import { verifyPassword } from "@/lib/password";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { authConfig } from "@/lib/auth.config";
import { MfaRequiredSignin, MfaInvalidSignin, verifyTotpCode, consumeBackupCode } from "@/lib/mfa";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z.string().trim().optional(),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const MFA_MAX_ATTEMPTS = 5;
const MFA_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
// Intervalle de revérification du jeton contre la base (voir callbacks plus
// bas). 0 en test : chaque appel revérifie, pour un comportement déterministe.
const SESSION_REVALIDATE_INTERVAL_MS = Number(process.env.SESSION_REVALIDATE_INTERVAL_MS ?? 5 * 60 * 1000);

// Sans ces deux variables, next-auth plante dès son initialisation (toute
// authentification, y compris par mot de passe, devient impossible) : le
// provider Google n'est donc enregistré que si la configuration est complète.
export function isGoogleAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(db),
  providers: [
    ...(isGoogleAuthConfigured()
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
        totp: { label: "Code de vérification", type: "text" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const email = parsed.data.email.toLowerCase().trim();
        const rateLimitKey = `login:${email}`;

        // Verrou anti-brute-force par identifiant : ne dépend pas de l'IP pour
        // rester efficace derrière un proxy/CDN partagé.
        const rl = await checkRateLimit(rateLimitKey, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_MS);
        if (!rl.allowed) return null;

        const user = await db.user.findUnique({ where: { email } });

        // Réponse constante (pas de fuite d'information) : compte inexistant,
        // inactif ou sans mot de passe défini (ex. compte 100% OAuth) échouent
        // de la même façon qu'un mauvais mot de passe.
        if (!user || !user.isActive || !user.passwordHash) return null;

        if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
          return null;
        }

        // Mot de passe temporaire expiré (invitation consultant/admin) : le
        // compte doit passer par "mot de passe oublié" pour en obtenir un
        // nouveau plutôt que de continuer à utiliser l'ancien indéfiniment.
        if (user.mustChangePassword && user.passwordExpiresAt && user.passwordExpiresAt.getTime() < Date.now()) {
          return null;
        }

        const valid = await verifyPassword(user.passwordHash, parsed.data.password);

        if (!valid) {
          const attempts = user.failedLoginAttempts + 1;
          const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
          await db.user.update({
            where: { id: user.id },
            data: {
              failedLoginAttempts: attempts,
              lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null,
            },
          });
          await db.auditLog.create({
            data: {
              organizationId: user.organizationId,
              userId: user.id,
              action: shouldLock ? "LOGIN_LOCKED" : "LOGIN_FAILED",
              resource: "user",
              resourceId: user.id,
            },
          });
          return null;
        }

        // Double authentification (CORE-13) : vérifiée après le mot de passe
        // pour ne jamais compter un code TOTP erroné comme un mot de passe
        // erroné (verrou anti-brute-force distinct, voir lib/mfa.ts).
        let consumedBackupCodes: string[] | null = null;
        if (user.mfaEnabled) {
          if (!parsed.data.totp) {
            throw new MfaRequiredSignin();
          }

          const mfaRateLimitKey = `mfa:${user.id}`;
          const mfaRl = await checkRateLimit(mfaRateLimitKey, MFA_MAX_ATTEMPTS, MFA_RATE_LIMIT_WINDOW_MS);
          if (!mfaRl.allowed) {
            throw new MfaInvalidSignin();
          }

          let mfaValid = verifyTotpCode(user.mfaSecret ?? "", parsed.data.totp);
          if (!mfaValid) {
            consumedBackupCodes = consumeBackupCode(user.mfaBackupCodes, parsed.data.totp);
            mfaValid = consumedBackupCodes !== null;
          }

          if (!mfaValid) {
            await db.auditLog.create({
              data: {
                organizationId: user.organizationId,
                userId: user.id,
                action: "MFA_CODE_INVALID",
                resource: "user",
                resourceId: user.id,
              },
            });
            throw new MfaInvalidSignin();
          }

          await resetRateLimit(mfaRateLimitKey);
        }

        await resetRateLimit(rateLimitKey);
        await db.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
            ...(consumedBackupCodes !== null ? { mfaBackupCodes: consumedBackupCodes } : {}),
          },
        });
        await db.auditLog.create({
          data: {
            organizationId: user.organizationId,
            userId: user.id,
            action: "LOGIN_SUCCESS",
            resource: "user",
            resourceId: user.id,
          },
        });
        if (consumedBackupCodes !== null) {
          await db.auditLog.create({
            data: {
              organizationId: user.organizationId,
              userId: user.id,
              action: "MFA_BACKUP_CODE_USED",
              resource: "user",
              resourceId: user.id,
            },
          });
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          organizationId: user.organizationId,
          mustChangePassword: user.mustChangePassword,
          mfaEnabled: user.mfaEnabled,
        };
      },
    }),
  ],
  // Callbacks propres à cette instance Node (Prisma indisponible en Edge
  // Runtime, voir lib/auth.config.ts) : remplacent délibérément celles
  // d'authConfig plutôt que de les réutiliser, pour ajouter la
  // revérification périodique ci-dessous sans jamais risquer de charger
  // Prisma dans le middleware Edge (qui garde la version simple partagée).
  callbacks: {
    async signIn({ user }) {
      if (!user.id) return true;
      return isUserAllowedToSignIn(user.id);
    },
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as { role?: string }).role;
        token.organizationId = (user as { organizationId?: string }).organizationId;
        token.mustChangePassword = (user as { mustChangePassword?: boolean }).mustChangePassword ?? false;
        token.mfaEnabled = (user as { mfaEnabled?: boolean }).mfaEnabled ?? false;
        (token as { revalidatedAt?: number }).revalidatedAt = Date.now();
        return token;
      }

      // Revérification périodique contre la base : sans elle, un compte
      // désactivé ou supprimé (voir deleteOrganizationUser, lib/users.ts),
      // un changement de rôle ou la désactivation du MFA par un
      // administrateur ne prendraient effet qu'à l'expiration naturelle du
      // jeton — 30 jours par défaut en l'absence de maxAge explicite — et
      // non à l'action elle-même. Sous la stratégie JWT (session.strategy),
      // supprimer les lignes Session en base (comme le fait
      // deleteOrganizationUser) n'invalide rien par soi-même : le jeton
      // déjà émis reste valide tant qu'il n'est pas revérifié. Trouvé le
      // 2026-12-24 lors de l'audit de sécurité nocturne.
      const revalidatedAt = (token as { revalidatedAt?: number }).revalidatedAt ?? 0;
      if (Date.now() - revalidatedAt < SESSION_REVALIDATE_INTERVAL_MS) {
        return token;
      }

      if (!token.sub) return token;

      const dbUser = await db.user.findUnique({
        where: { id: token.sub },
        select: { isActive: true, deletedAt: true, role: true, organizationId: true, mustChangePassword: true, mfaEnabled: true },
      });

      if (!dbUser || !dbUser.isActive || dbUser.deletedAt) {
        (token as { revoked?: boolean }).revoked = true;
        return token;
      }

      token.role = dbUser.role;
      token.organizationId = dbUser.organizationId;
      token.mustChangePassword = dbUser.mustChangePassword;
      token.mfaEnabled = dbUser.mfaEnabled;
      (token as { revalidatedAt?: number }).revalidatedAt = Date.now();
      return token;
    },
    async session({ session, token }) {
      if ((token as { revoked?: boolean }).revoked) {
        // Jeton revérifié et rejeté (compte désactivé/supprimé) : annuler la
        // session plutôt que de la compléter, pour que les ~200 routes qui
        // vérifient `if (!session?.user) ...` à travers l'application
        // traitent cet appel comme non authentifié, sans qu'aucune d'elles
        // n'ait à connaître ce mécanisme.
        return { ...session, user: undefined } as unknown as typeof session;
      }
      if (session.user) {
        session.user.id = token.sub!;
        (session.user as { role?: string }).role = token.role as string;
        (session.user as { organizationId?: string }).organizationId = token.organizationId as string;
        (session.user as { mustChangePassword?: boolean }).mustChangePassword = token.mustChangePassword as boolean;
        (session.user as { mfaEnabled?: boolean }).mfaEnabled = token.mfaEnabled as boolean;
      }
      return session;
    },
  },
});
