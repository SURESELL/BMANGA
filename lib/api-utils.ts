import { timingSafeEqual } from "crypto";

/**
 * Compare deux secrets (jeton, mot de passe partagé) en temps constant :
 * une comparaison `===`/`!==` directe sur des chaînes sort dès le premier
 * octet différent, ce qui fuit en théorie la longueur du préfixe correct
 * par mesure de latence (CWE-208). `timingSafeEqual` exige des buffers de
 * même longueur ou lève une exception — on retourne `false` directement
 * dans ce cas plutôt que de laisser l'exception se propager, la longueur
 * d'un secret serveur (jamais dérivée d'une entrée utilisateur ici) n'étant
 * pas elle-même une information sensible à protéger.
 */
export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Échappe une valeur fournie par un utilisateur (nom, nom d'organisation)
 * avant interpolation dans un gabarit d'e-mail HTML (`lib/email.ts`). Sans
 * cela, un nom contenant `<a href="...">`/`<script>` apparaîtrait tel quel
 * dans l'e-mail envoyé — la plupart des clients mail bloquent déjà
 * l'exécution de script, mais pas l'ajout de liens ou de mise en forme
 * trompeurs. Les acteurs concernés (un ORG_ADMIN qui invite un collègue, un
 * admin qui nomme sa propre organisation) sont déjà des rôles de confiance,
 * d'où la sévérité limitée, mais le coût de l'échapper est nul.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * Retire d'un corps de requête client les clés qui ne doivent jamais être
 * assignables en masse (identifiants, clés étrangères de tenant, horodatages
 * gérés par Prisma) avant de le passer tel quel à un `update()`. Sans ce
 * filtre, un PATCH qui fait `data: { ...body }` laisserait un appelant
 * réassigner une ressource à une autre organisation en incluant simplement
 * `organizationId` (ou l'équivalent `planId`/`siteId` selon le modèle) dans
 * le corps de la requête — un contournement direct du scoping multi-tenant.
 */
export function omitProtectedFields<T extends Record<string, unknown>>(
  body: T,
  extraKeys: string[] = []
): Record<string, unknown> {
  const protectedKeys = new Set(["id", "organizationId", "createdAt", "updatedAt", ...extraKeys]);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!protectedKeys.has(key)) result[key] = value;
  }
  return result;
}
