import { test, expect } from "@playwright/test";
import { e2eDb, registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Trouvaille Vercel "Concurrent AI reads bypass the paid-call throttle"
// (2026-12-27) : POST /api/data-sources/[id]/ai-read lisait le dernier
// AuditLog de lecture AVANT l'appel IA (lent, payant), mais n'écrivait le
// nouveau qu'APRÈS cet appel — deux requêtes concurrentes sur la même
// source lisaient donc toutes les deux la même dernière lecture (périmée
// ou absente) et passaient toutes les deux le contrôle, déclenchant chacune
// un appel payant réel. Ce test exige DATA_AI_READING_ENABLED=true,
// jamais défini dans l'environnement de test standard (voir
// data-sources.spec.ts) : à lancer explicitement avec cette variable.

const suffix = `e2e-ai-throttle-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("deux lectures IA concurrentes sur la même source : une seule passe le throttle, l'autre est immédiatement refusée (429)", async ({ page }) => {
  test.skip(process.env.DATA_AI_READING_ENABLED !== "true", "Nécessite DATA_AI_READING_ENABLED=true");

  await registerAndEnrollAdminViaUI(page, suffix);
  const org = await e2eDb.organization.findFirstOrThrow({ where: { name: `E2E Org ${suffix}` } });

  // Ni fichier ni lien : une fois le throttle passé, la requête échoue de
  // façon déterministe (400, "aucun fichier ni lien à lire") sans jamais
  // appeler l'API Anthropic ni dépendre d'une clé configurée dans ce test.
  const source = await e2eDb.dataSource.create({
    data: {
      organizationId: org.id,
      origin: "INTERNAL",
      reference: `Source throttle ${suffix}`,
      fingerprint: `fp-${suffix}`,
      quarantineStatus: "CLEARED",
    },
  });

  const [first, second] = await Promise.all([
    page.request.post(`/api/data-sources/${source.id}/ai-read`),
    page.request.post(`/api/data-sources/${source.id}/ai-read`),
  ]);

  const statuses = [first.status(), second.status()].sort((a, b) => a - b);
  // L'une des deux passe le throttle (400, pas de contenu à lire) ; l'autre
  // est rejetée par le throttle lui-même (429). Si les deux obtenaient 400,
  // le throttle n'aurait protégé personne : c'est exactement la régression
  // que ce test ferme.
  expect(statuses).toEqual([400, 429]);
});
