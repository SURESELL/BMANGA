import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Revue des mesures (cahier des charges §4) : les vraies routes API sont
// appelées contre une vraie base ; seule la session est simulée.
const session = vi.hoisted(() => ({ user: null as null | { id: string; organizationId?: string; role: string } }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { GET as listMeasures, POST as createMeasure } from "@/app/api/risks/[id]/measures/route";
import { GET as getRisk, PATCH as patchRisk } from "@/app/api/risks/[id]/route";
import { POST as createRisk } from "@/app/api/risks/route";
import { DELETE as deleteMeasure, PATCH as patchMeasure } from "@/app/api/risk-measures/[id]/route";
import { POST as addEvidence } from "@/app/api/risk-measures/[id]/evidences/route";
import { POST as bulk } from "@/app/api/risk-measures/bulk/route";

const suffix = `measures-${Date.now()}`;
let org: { id: string };
let otherOrg: { id: string };
let manager: { id: string };
let outsider: { id: string };

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

function request(body?: unknown) {
  return new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body ?? {}) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function loginAs(role: UserRole, organizationId = org.id, id = manager.id) {
  session.user = { id, organizationId, role };
}

async function makeRisk(level: "MEDIUM" | "CRITICAL" = "MEDIUM", organizationId = org.id) {
  const [f, g, score] = level === "CRITICAL" ? [5, 5, 25] : [3, 3, 9];
  return db.risk.create({
    data: {
      organizationId, hazardDescription: `Risque ${level} ${suffix}`, riskLevel: level,
      grossFrequency: f, grossGravity: g, grossMastery: 1, grossRisk: score,
      residualFrequency: f, residualGravity: g, residualMastery: 1, residualRisk: score,
    },
  });
}

async function makeMeasure(riskId: string, organizationId = org.id) {
  return db.riskMeasure.create({ data: { riskId, organizationId, description: "Installer un garde-corps" } });
}

async function patch(id: string, body: unknown) {
  const res = await patchMeasure(request(body), ctx(id));
  return { status: res.status, body: await res.json() };
}

async function runBulk(body: unknown) {
  const res = await bulk(request(body));
  return { status: res.status, body: await res.json() };
}

const lastLog = (resourceId: string) =>
  db.auditLog.findFirst({ where: { resourceId, organizationId: org.id }, orderBy: { createdAt: "desc" } });

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Org ${suffix}`, slug: suffix } });
  otherOrg = await db.organization.create({ data: { name: `Autre ${suffix}`, slug: `autre-${suffix}` } });
  manager = await db.user.create({
    data: { email: `m-${suffix}@preuvia.test`, name: "Responsable", organizationId: org.id, role: "SITE_MANAGER" },
  });
  outsider = await db.user.create({
    data: { email: `o-${suffix}@preuvia.test`, organizationId: otherOrg.id, role: "ORG_ADMIN" },
  });
});

beforeEach(() => loginAs("SITE_MANAGER"));

afterAll(async () => {
  const orgs = { organizationId: { in: [org.id, otherOrg.id] } };
  await db.auditLog.deleteMany({ where: orgs });
  await db.riskMeasure.deleteMany({ where: orgs });
  await db.actionPlan.deleteMany({ where: orgs });
  await db.risk.deleteMany({ where: orgs });
  await db.user.deleteMany({ where: orgs });
  await db.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
  await db.$disconnect();
});

describe("création et liste", () => {
  it("crée une mesure « À examiner », sans présélection, et la liste", async () => {
    const risk = await makeRisk();
    const res = await createMeasure(request({ description: "Former les équipes" }), ctx(risk.id));
    expect(res.status).toBe(201);
    const measure = await res.json();
    expect(measure).toMatchObject({ reviewStatus: "TO_REVIEW", hazardPresent: null, efficacyVerified: false });

    const list = await (await listMeasures(request(), ctx(risk.id))).json();
    expect(list.map((m: { id: string }) => m.id)).toEqual([measure.id]);
  });

  it("le texte libre saisi à la création d'un risque devient aussi une mesure à examiner", async () => {
    const res = await createRisk(
      request({ hazardDescription: "Chute de hauteur", existingMeasures: "Harnais", grossFrequency: 2, grossGravity: 2, grossMastery: 1 }),
    );
    expect(res.status).toBe(201);
    const risk = await res.json();
    expect(risk.existingMeasures).toBe("Harnais");
    const measures = await db.riskMeasure.findMany({ where: { riskId: risk.id } });
    expect(measures).toHaveLength(1);
    expect(measures[0]).toMatchObject({ description: "Harnais", reviewStatus: "TO_REVIEW" });
  });

  it("isole les organisations et applique les rôles", async () => {
    const risk = await makeRisk();
    const measure = await makeMeasure(risk.id);

    loginAs("ORG_ADMIN", otherOrg.id, outsider.id);
    expect((await listMeasures(request(), ctx(risk.id))).status).toBe(404);
    expect((await createMeasure(request({ description: "Intrusion" }), ctx(risk.id))).status).toBe(404);
    expect((await patch(measure.id, { comment: "x" })).status).toBe(404);
    expect((await deleteMeasure(request(), ctx(measure.id))).status).toBe(404);
    expect((await runBulk({ ids: [measure.id], reviewStatus: "TODO" })).status).toBe(400);

    loginAs("VIEWER");
    expect((await listMeasures(request(), ctx(risk.id))).status).toBe(200);
    expect((await patch(measure.id, { comment: "x" })).status).toBe(403);
    loginAs("EMPLOYEE");
    expect((await deleteMeasure(request(), ctx(measure.id))).status).toBe(403);
    session.user = null;
    expect((await patch(measure.id, { comment: "x" })).status).toBe(401);

    expect(await db.riskMeasure.findUnique({ where: { id: measure.id } })).toMatchObject({ comment: null, reviewStatus: "TO_REVIEW" });
  });
});

describe("session sans organisation", () => {
  it("un consultant sans organisation n'accède à aucun risque ni mesure", async () => {
    const risk = await makeRisk();
    const measure = await makeMeasure(risk.id);
    session.user = { id: manager.id, role: "CONSULTANT" };
    expect((await getRisk(request(), ctx(risk.id))).status).toBe(400);
    expect((await patchRisk(request({ notes: "x" }), ctx(risk.id))).status).toBe(400);
    expect((await listMeasures(request(), ctx(risk.id))).status).toBe(400);
    expect((await patch(measure.id, { comment: "x" })).status).toBe(400);
  });
});

describe("Fait et efficacité", () => {
  it("exige un justificatif, horodate et enregistre l'auteur", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    expect((await patch(measure.id, { reviewStatus: "DONE" })).status).toBe(400);

    const ok = await patch(measure.id, { reviewStatus: "DONE", completionJustification: "PV du 12/12", verificationRequired: true });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ reviewStatus: "DONE", verificationRequired: true, efficacyVerified: false });
    expect(ok.body.completedByUser.id).toBe(manager.id);
    expect(ok.body.completedAt).not.toBeNull();
    expect((await lastLog(measure.id))?.details).toMatchObject({ previousStatus: "TO_REVIEW", newStatus: "DONE" });
  });

  it("bloque la baisse du risque résiduel jusqu'à l'efficacité vérifiée, et la révoque si elle est annulée", async () => {
    const risk = await makeRisk();
    const measure = await makeMeasure(risk.id);
    const lower = () => patchRisk(request({ residualMastery: 3 }), ctx(risk.id));

    expect((await lower()).status).toBe(400);
    await patch(measure.id, { reviewStatus: "DONE", completionJustification: "PV", verificationRequired: true });
    const refused = await lower();
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toContain("efficacité vérifiée");
    expect((await patchRisk(request({ riskLevel: "LOW" }), ctx(risk.id))).status).toBe(400);
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({ residualRisk: 9, residualMastery: 1 });

    // Vérifier l'efficacité est une décision de validation, pas de saisie.
    loginAs("EMPLOYEE");
    expect((await patch(measure.id, { efficacyVerified: true })).status).toBe(403);
    loginAs("SITE_MANAGER");
    const verified = await patch(measure.id, { efficacyVerified: true });
    expect(verified.body.efficacyVerifiedByUser.id).toBe(manager.id);

    expect((await lower()).status).toBe(200);
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({ residualRisk: 3, residualMastery: 3 });

    // Annulation tracée : la décision disparaît, son contenu reste au journal.
    const undone = await patch(measure.id, { reviewStatus: "TO_REVIEW" });
    expect(undone.body).toMatchObject({ reviewStatus: "TO_REVIEW", efficacyVerified: false, completionJustification: null, residualRiskReset: true });
    expect((await lastLog(measure.id))?.details).toMatchObject({
      previousStatus: "DONE", newStatus: "TO_REVIEW", previous: { completionJustification: "PV", efficacyVerified: true },
    });
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({ residualRisk: 9, residualMastery: 1 });
    expect((await lastLog(risk.id))?.action).toBe("RISK_RESIDUAL_RESET");
  });

  it("remplacer la description d'une mesure vérifiée invalide l'approbation (employé) ou la renouvelle (responsable qui reconfirme)", async () => {
    const risk = await makeRisk();
    const measure = await makeMeasure(risk.id);
    await patch(measure.id, { reviewStatus: "DONE", completionJustification: "PV", verificationRequired: true });
    await patch(measure.id, { efficacyVerified: true });
    await patchRisk(request({ residualMastery: 3 }), ctx(risk.id));
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({ residualRisk: 3, residualMastery: 3 });

    // Un employé (risks.update) ne peut pas valider l'efficacité
    // (risks.validate), mais pouvait jusqu'ici remplacer la description
    // d'une mesure déjà validée sans que cette validation ne soit jamais
    // invalidée — le tampon du responsable restait affiché sur un contenu
    // qu'il n'a jamais revu.
    loginAs("EMPLOYEE");
    const replaced = await patch(measure.id, { description: "Installer un garde-corps ET un filet" });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({
      description: "Installer un garde-corps ET un filet",
      reviewStatus: "DONE", // la correction reste dans le même état, ce n'est pas une annulation
      efficacyVerified: false,
      efficacyVerifiedByUser: null,
      residualRiskReset: true,
    });
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({ residualRisk: 9, residualMastery: 1 });

    // Un responsable qui corrige le contenu ET reconfirme l'efficacité dans
    // la même requête enregistre une nouvelle décision (horodatage et
    // approbateur à jour), pas l'ancienne laissée en place par erreur.
    loginAs("SITE_MANAGER");
    const reverified = await patch(measure.id, { description: "Garde-corps renforcé", efficacyVerified: true });
    expect(reverified.status).toBe(200);
    expect(reverified.body.efficacyVerified).toBe(true);
    expect(reverified.body.efficacyVerifiedByUser.id).toBe(manager.id);
    expect(reverified.body.efficacyVerifiedAt).not.toBeNull();
  });

  it("modifier un champ hors description (commentaire) sur une mesure vérifiée n'invalide pas l'approbation", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    await patch(measure.id, { reviewStatus: "DONE", completionJustification: "PV", verificationRequired: true });
    await patch(measure.id, { efficacyVerified: true });

    loginAs("EMPLOYEE");
    const commented = await patch(measure.id, { comment: "RAS lors du dernier contrôle" });
    expect(commented.status).toBe(200);
    expect(commented.body).toMatchObject({ comment: "RAS lors du dernier contrôle", efficacyVerified: true });
    expect(commented.body.efficacyVerifiedByUser.id).toBe(manager.id);
  });

  it("une réévaluation brute à la hausse n'est pas une baisse déguisée du résiduel", async () => {
    const risk = await makeRisk();
    expect((await patchRisk(request({ grossFrequency: 5, grossGravity: 5 }), ctx(risk.id))).status).toBe(200);
    expect(await db.risk.findUnique({ where: { id: risk.id } })).toMatchObject({
      grossRisk: 25, residualFrequency: 5, residualGravity: 5, residualRisk: 25,
    });
  });
});

describe("À faire", () => {
  it("crée une action liée complète, avec date imposée", async () => {
    const risk = await makeRisk();
    const measure = await makeMeasure(risk.id);
    const res = await patch(measure.id, {
      reviewStatus: "TODO",
      actionPlan: {
        priority: 2, priorityReason: "Mise en demeure", ownerId: manager.id, dueDate: inDays(30), dueDateType: "MANDATORY",
        budget: 1200, resources: "Prestataire", successCriteria: "Contrôle conforme",
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.missingAssignment).toBe(false);
    const plan = await db.actionPlan.findUniqueOrThrow({ where: { id: res.body.actionPlanId } });
    expect(plan).toMatchObject({
      riskId: risk.id, organizationId: org.id, title: "Installer un garde-corps", priority: 2, priorityReason: "Mise en demeure",
      ownerId: manager.id, dueDateType: "MANDATORY", budget: 1200, resources: "Prestataire", successCriteria: "Contrôle conforme",
    });
  });

  it("propose priorité et délai conseillé par défaut, signale l'affectation manquante, puis la lève", async () => {
    const measure = await makeMeasure((await makeRisk("CRITICAL")).id);
    const res = await patch(measure.id, { reviewStatus: "TODO" });
    expect(res.status).toBe(200);
    expect(res.body.missingAssignment).toBe(true);
    expect(res.body.actionPlan).toMatchObject({ priority: 1, dueDateType: "RECOMMENDED", ownerId: null });
    expect(res.body.actionPlan.priorityReason).toContain("critique");

    const assigned = await patch(measure.id, { actionPlan: { ownerId: manager.id } });
    expect(assigned.body.missingAssignment).toBe(false);
    expect(assigned.body.actionPlanId).toBe(res.body.actionPlanId);
  });

  it("refuse une date imposée sans échéance et un pilote d'une autre organisation, sans rien écrire", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    const mandatory = await patch(measure.id, { reviewStatus: "TODO", actionPlan: { dueDateType: "MANDATORY" } });
    expect(mandatory.status).toBe(400);
    expect((await patch(measure.id, { reviewStatus: "TODO", actionPlan: { ownerId: outsider.id } })).status).toBe(400);
    expect(await db.riskMeasure.findUnique({ where: { id: measure.id } })).toMatchObject({ reviewStatus: "TO_REVIEW", actionPlanId: null });
  });

  it("rattache une action existante, une seule fois, jamais celle d'une autre organisation", async () => {
    const risk = await makeRisk();
    const [first, second] = [await makeMeasure(risk.id), await makeMeasure(risk.id)];
    const plan = await db.actionPlan.create({ data: { organizationId: org.id, riskId: risk.id, title: "Existante" } });
    const foreign = await db.actionPlan.create({ data: { organizationId: otherOrg.id, title: "Étrangère" } });

    const linked = await patch(first.id, { reviewStatus: "TODO", actionPlan: { id: plan.id } });
    expect(linked.body.actionPlan).toMatchObject({ id: plan.id, title: "Existante" });
    expect((await patch(second.id, { reviewStatus: "TODO", actionPlan: { id: plan.id } })).status).toBe(409);
    expect((await patch(second.id, { reviewStatus: "TODO", actionPlan: { id: foreign.id } })).status).toBe(404);
  });
});

describe("Non applicable", () => {
  it("refuse sans justification ou sans date future, accepte et trace sinon", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    const na = { reviewStatus: "NOT_APPLICABLE" };
    expect((await patch(measure.id, na)).status).toBe(400);
    expect((await patch(measure.id, { ...na, naJustification: "Pas de mezzanine" })).status).toBe(400);
    expect((await patch(measure.id, { ...na, naReviewDate: inDays(90) })).status).toBe(400);
    expect((await patch(measure.id, { ...na, naJustification: "Pas de mezzanine", naReviewDate: inDays(-1) })).status).toBe(400);

    const ok = await patch(measure.id, { ...na, naJustification: "Pas de mezzanine", naReviewDate: inDays(90) });
    expect(ok.status).toBe(200);
    expect(ok.body.naDecidedByUser.id).toBe(manager.id);
    expect(ok.body.naDecidedAt).not.toBeNull();
    expect((await lastLog(measure.id))?.details).toMatchObject({ newStatus: "NOT_APPLICABLE", next: { naJustification: "Pas de mezzanine" } });
  });
});

describe("photo et suppression", () => {
  it("accepte une URL http(s) seulement ; la suppression reste consignée", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    expect((await addEvidence(request({ fileUrl: "javascript:alert(1)" }), ctx(measure.id))).status).toBe(400);
    expect((await addEvidence(request({ fileUrl: "https://example.test/p.jpg" }), ctx(measure.id))).status).toBe(201);
    expect(await db.evidence.findFirst({ where: { riskMeasureId: measure.id } })).toMatchObject({ type: "PHOTO", organizationId: org.id });

    expect((await deleteMeasure(request(), ctx(measure.id))).status).toBe(200);
    expect(await db.riskMeasure.findUnique({ where: { id: measure.id } })).toBeNull();
    expect(await lastLog(measure.id)).toMatchObject({
      action: "RISK_MEASURE_DELETE",
      details: { previous: { evidences: [{ fileUrl: "https://example.test/p.jpg" }] } },
    });
  });
});

describe("traitement groupé", () => {
  it("aperçu sans écriture, refus des risques critiques, puis exécution des seules éligibles", async () => {
    const normal = await makeMeasure((await makeRisk()).id);
    const critical = await makeMeasure((await makeRisk("CRITICAL")).id);
    const payload = { ids: [normal.id, critical.id], reviewStatus: "DONE", completionJustification: "Contrôle annuel" };
    const statuses = async () =>
      (await db.riskMeasure.findMany({ where: { id: { in: payload.ids } }, orderBy: { createdAt: "asc" } })).map((m) => m.reviewStatus);

    const preview = await runBulk({ ...payload, dryRun: true });
    expect(preview.status).toBe(200);
    expect(preview.body.eligible.map((m: { id: string }) => m.id)).toEqual([normal.id]);
    expect(preview.body.excluded).toEqual([expect.objectContaining({ id: critical.id, reason: expect.stringContaining("critique") })]);
    expect(await statuses()).toEqual(["TO_REVIEW", "TO_REVIEW"]);

    const refused = await runBulk(payload);
    expect(refused.status).toBe(400);
    expect(refused.body.excluded[0].id).toBe(critical.id);
    expect(await statuses()).toEqual(["TO_REVIEW", "TO_REVIEW"]);

    const executed = await runBulk({ ...payload, ids: [normal.id] });
    expect(executed.status).toBe(200);
    expect(executed.body.updated).toEqual([normal.id]);
    expect(await statuses()).toEqual(["DONE", "TO_REVIEW"]);
    expect((await lastLog(normal.id))?.details).toMatchObject({ bulk: true });

    // « À faire » reste possible en lot sur un risque critique.
    expect((await runBulk({ ids: [critical.id], reviewStatus: "TODO" })).status).toBe(200);
  });

  it("refuse un justificatif manquant et toute efficacité vérifiée en lot", async () => {
    const measure = await makeMeasure((await makeRisk()).id);
    expect((await runBulk({ ids: [measure.id], reviewStatus: "DONE", dryRun: true })).status).toBe(400);
    const efficacy = { ids: [measure.id], reviewStatus: "DONE", completionJustification: "x", efficacyVerified: true };
    expect((await runBulk(efficacy)).status).toBe(400);
  });
});

describe("reprise des mesures existantes", () => {
  it("le SQL de la migration crée une mesure TO_REVIEW par texte non vide, sans doublon ni perte", async () => {
    const dir = join(process.cwd(), "prisma/migrations");
    const name = readdirSync(dir).find((d) => d.endsWith("p1_risk_measure_review")) ?? "";
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- chemin interne au dépôt
    const sql = readFileSync(join(dir, name, "migration.sql"), "utf8");
    const insert = sql.slice(sql.indexOf('INSERT INTO "risk_measures"'));

    const withText = await makeRisk();
    const blank = await makeRisk();
    await db.risk.update({ where: { id: withText.id }, data: { existingMeasures: "Casque\nGants" } });
    await db.risk.update({ where: { id: blank.id }, data: { existingMeasures: "  \n " } });

    // Transaction annulée : l'INSERT vise tous les risques de la base, y
    // compris ceux des autres fichiers de test exécutés en parallèle.
    const rollback = new Error("rollback");
    await db
      .$transaction(async (tx) => {
        await tx.$executeRawUnsafe(insert);
        await tx.$executeRawUnsafe(insert);
        const measures = await tx.riskMeasure.findMany({ where: { riskId: { in: [withText.id, blank.id] } } });
        expect(measures).toHaveLength(1);
        expect(measures[0]).toMatchObject({
          riskId: withText.id, organizationId: org.id, description: "Casque\nGants", reviewStatus: "TO_REVIEW", completedAt: null,
        });
        expect((await tx.risk.findUniqueOrThrow({ where: { id: withText.id } })).existingMeasures).toBe("Casque\nGants");
        throw rollback;
      })
      .catch((e) => {
        if (e !== rollback) throw e;
      });
  });
});
