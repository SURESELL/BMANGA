import { execSync } from "child_process";
import { inspect } from "util";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Cloisonnement des comptes SANS organisation (consultant de cabinet, super
// administrateur). Prisma ignore un filtre `undefined` : le motif
// `organizationId: orgId ?? undefined` leur ouvrait les ressources de toutes
// les organisations. Les vraies routes et pages sont appelées contre une vraie
// base ; seule la session est simulée.
type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import * as actionPlan from "@/app/api/action-plans/[id]/route";
import * as auditProgram from "@/app/api/audit-programs/[id]/route";
import * as audit from "@/app/api/audits/[id]/route";
import * as exposure from "@/app/api/chemical-products/[id]/exposure-assessments/route";
import * as chemical from "@/app/api/chemical-products/[id]/route";
import * as sds from "@/app/api/chemical-products/[id]/safety-data-sheets/route";
import * as review from "@/app/api/chemical-products/[id]/substitution-reviews/[reviewId]/route";
import * as reviews from "@/app/api/chemical-products/[id]/substitution-reviews/route";
import * as consent from "@/app/api/consent-versions/[versionId]/consent/route";
import * as document from "@/app/api/documents/[id]/route";
import * as externalCompany from "@/app/api/external-companies/[id]/route";
import * as aipd from "@/app/api/gdpr/processing-activities/[id]/aipd/route";
import * as consentVersions from "@/app/api/gdpr/processing-activities/[id]/consent-versions/route";
import * as activity from "@/app/api/gdpr/processing-activities/[id]/route";
import * as investigation from "@/app/api/incidents/[id]/investigations/[investigationId]/route";
import * as investigations from "@/app/api/incidents/[id]/investigations/route";
import * as incident from "@/app/api/incidents/[id]/route";
import * as jobRequirement from "@/app/api/job-requirements/[id]/route";
import * as jobRiskSheet from "@/app/api/job-risk-sheets/[id]/route";
import * as capaAction from "@/app/api/non-conformities/[id]/capa-actions/[actionId]/route";
import * as capaActions from "@/app/api/non-conformities/[id]/capa-actions/route";
import * as effectiveness from "@/app/api/non-conformities/[id]/effectiveness-review/route";
import * as nonConformity from "@/app/api/non-conformities/[id]/route";
import * as preventionPlan from "@/app/api/prevention-plans/[id]/route";
import * as regulation from "@/app/api/regulation/[id]/route";
import * as regulationList from "@/app/api/regulation/route";
import * as rgpdExport from "@/app/api/rgpd/export/route";
import * as communication from "@/app/api/safety-communications/[id]/route";
import * as observation from "@/app/api/safety-observations/[id]/route";
import * as skill from "@/app/api/skills/[id]/route";
import * as modules from "@/app/api/training/[id]/modules/route";
import * as trainingSession from "@/app/api/training/[id]/sessions/[sessionId]/route";
import * as trainingSessions from "@/app/api/training/[id]/sessions/route";
import * as workPermit from "@/app/api/work-permits/[id]/route";
import * as workerSkill from "@/app/api/worker-skills/[id]/route";

import AuditProgramPage from "@/app/(dashboard)/audit-programs/[id]/page";
import AuditPage from "@/app/(dashboard)/audits/[id]/page";
import ChemicalPage from "@/app/(dashboard)/chemical/[id]/page";
import AipdPage from "@/app/(dashboard)/gdpr/register/[id]/aipd/page";
import ConsentPage from "@/app/(dashboard)/gdpr/register/[id]/consent/page";
import ActivityPage from "@/app/(dashboard)/gdpr/register/[id]/page";
import IncidentPage from "@/app/(dashboard)/incidents/[id]/page";
import ObservationPage from "@/app/(dashboard)/safety-observations/[id]/page";

const suffix = `orgless-${Date.now()}`;
const SECRET = `Confidentiel ${suffix}`;
const day = "2027-01-15T09:00:00.000Z";
let org: { id: string };
let otherOrg: { id: string };
let admin: { id: string };
let otherAdmin: { id: string };
let superAdmin: { id: string };
let consultant: { id: string };

const asAdmin = (): SessionUser => ({ id: admin.id, organizationId: org.id, role: "ORG_ADMIN" });
const asOtherAdmin = (): SessionUser => ({ id: otherAdmin.id, organizationId: otherOrg.id, role: "ORG_ADMIN" });
// SUPER_ADMIN d'abord : il passe tous les contrôles RBAC, seul le
// cloisonnement par organisation peut donc l'arrêter.
const orgless: [string, () => SessionUser][] = [
  ["super admin (null)", () => ({ id: superAdmin.id, organizationId: null, role: "SUPER_ADMIN" })],
  ["super admin (undefined)", () => ({ id: superAdmin.id, role: "SUPER_ADMIN" })],
  ["consultant (null)", () => ({ id: consultant.id, organizationId: null, role: "CONSULTANT" })],
];

type Params = Record<string, string>;
type Method = "GET" | "POST" | "PATCH" | "DELETE";
// Chaque route a son propre type de paramètres : le contrat commun suffit ici.
type RouteModule = Partial<Record<Method, unknown>>;
type Handler = (req: NextRequest, ctx: { params: Promise<Params> }) => Promise<Response>;

function call(route: RouteModule, method: Method, params: Params, body?: unknown) {
  const req = new NextRequest("http://localhost/api", {
    method,
    ...(method === "GET" || body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return (route[method] as Handler)(req, { params: Promise.resolve(params) });
}

const own = () => ({ organizationId: org.id });
const make = {
  actionPlan: () => db.actionPlan.create({ data: { ...own(), title: SECRET } }),
  auditProgram: () => db.auditProgram.create({ data: { ...own(), title: SECRET, year: 2027 } }),
  audit: () => db.audit.create({ data: { ...own(), title: SECRET, type: "INTERNAL" } }),
  chemical: () =>
    db.chemicalProduct.create({
      data: { ...own(), name: SECRET, substitutionReviews: { create: {} } },
      include: { substitutionReviews: true },
    }),
  document: () => db.document.create({ data: { ...own(), title: SECRET, type: "PROCEDURE" } }),
  company: () => db.externalCompany.create({ data: { ...own(), name: SECRET } }),
  activity: () => db.processingActivity.create({ data: { ...own(), name: SECRET } }),
  activityWithAipd: () => db.processingActivity.create({ data: { ...own(), name: SECRET, aipd: { create: {} } } }),
  consentVersion: () =>
    db.processingActivity.create({
      data: { ...own(), name: SECRET, consentVersions: { create: { version: 1, title: SECRET, content: "Texte" } } },
      include: { consentVersions: true },
    }),
  incident: () =>
    db.incident.create({
      data: { ...own(), type: "INCIDENT", title: SECRET, description: "Chute", occurredAt: new Date() },
    }),
  observation: () => db.safetyObservation.create({ data: { ...own(), description: SECRET } }),
  jobRiskSheet: () => db.jobRiskSheet.create({ data: { ...own(), jobTitle: SECRET } }),
  nonConformity: () =>
    db.nonConformity.create({
      data: { ...own(), title: SECRET, description: "Écart", capaActions: { create: { description: "Corriger", status: "DONE" } } },
      include: { capaActions: true },
    }),
  communication: () => db.safetyCommunication.create({ data: { ...own(), type: "POSTER", title: SECRET, content: "x" } }),
  skill: () => db.skill.create({ data: { ...own(), name: `${SECRET} ${Math.random()}` } }),
  course: () =>
    db.trainingCourse.create({
      data: {
        ...own(),
        title: SECRET,
        sessions: { create: { ...own(), startDate: new Date(day), endDate: new Date(day) } },
      },
      include: { sessions: true },
    }),
  permit: () => db.workPermit.create({ data: { ...own(), type: "FIRE", title: SECRET } }),
  regulation: () => db.regulation.create({ data: { ...own(), title: SECRET, domain: "HSE", source: "Interne" } }),
};
const id = async (p: Promise<{ id: string }>) => ({ id: (await p).id });

interface Case {
  name: string;
  route: RouteModule;
  method: Method;
  setup: () => Promise<Params>;
  /** Relit la ressource visée, pour prouver qu'un refus n'a rien écrit. */
  state?: (p: Params) => Promise<unknown>;
  body?: unknown;
  ok?: number;
}

/** GET/PATCH/DELETE d'une même ressource. */
function crud(
  name: string,
  route: RouteModule,
  setup: () => Promise<Params>,
  state: (p: Params) => Promise<unknown>,
  patch?: unknown
): Case[] {
  return (["GET", "PATCH", "DELETE"] as const)
    .filter((m) => route[m])
    .map((method) => ({ name, route, method, setup, state, body: method === "PATCH" ? patch : undefined }));
}

const chemicalState = (p: Params) =>
  db.chemicalProduct.findUnique({
    where: { id: p.id },
    include: { substitutionReviews: true, safetyDataSheets: true, exposureAssessments: true },
  });
const activityState = (p: Params) =>
  db.processingActivity.findUnique({ where: { id: p.id }, include: { aipd: true, consentVersions: true } });
const incidentState = (p: Params) => db.incident.findUnique({ where: { id: p.id }, include: { investigations: true } });
const ncState = (p: Params) => db.nonConformity.findUnique({ where: { id: p.id }, include: { capaActions: true } });
const courseState = (p: Params) =>
  db.trainingCourse.findUnique({ where: { id: p.id }, include: { modules: true, sessions: true } });
const consentState = (p: Params) => db.consentRecord.findMany({ where: { consentVersionId: p.versionId } });

const newChemical = () => id(make.chemical());
const newNc = () => id(make.nonConformity());
const newCourse = () => id(make.course());
const newIncident = () => id(make.incident());
const newInvestigation = async () => {
  const inc = await make.incident();
  const inv = await db.investigation.create({ data: { ...own(), incidentId: inc.id, findings: SECRET } });
  return { id: inc.id, investigationId: inv.id };
};
const newWorkerSkill = async () => {
  const s = await make.skill();
  return id(db.workerSkill.create({ data: { ...own(), userId: admin.id, skillId: s.id, createdBy: admin.id } }));
};

const cases: Case[] = [
  ...crud("action-plans/[id]", actionPlan, () => id(make.actionPlan()), (p) => db.actionPlan.findUnique({ where: { id: p.id } }), { title: "Modifié" }),
  ...crud("audit-programs/[id]", auditProgram, () => id(make.auditProgram()), (p) => db.auditProgram.findUnique({ where: { id: p.id } }), { title: "Modifié" }),
  ...crud("audits/[id]", audit, () => id(make.audit()), (p) => db.audit.findUnique({ where: { id: p.id } }), { notes: "Modifié" }),
  ...crud("chemical-products/[id]", chemical, newChemical, chemicalState, { name: "Modifié" }),
  { name: "exposure-assessments", route: exposure, method: "GET", setup: newChemical },
  { name: "exposure-assessments", route: exposure, method: "POST", setup: newChemical, state: chemicalState, body: { riskLevel: "HIGH" }, ok: 201 },
  { name: "safety-data-sheets", route: sds, method: "GET", setup: newChemical },
  { name: "safety-data-sheets", route: sds, method: "POST", setup: newChemical, state: chemicalState, body: { fileUrl: "https://x.test/f.pdf" }, ok: 201 },
  { name: "substitution-reviews", route: reviews, method: "GET", setup: newChemical },
  { name: "substitution-reviews", route: reviews, method: "POST", setup: newChemical, state: chemicalState, body: { conclusion: "PLANNED" }, ok: 201 },
  {
    name: "substitution-reviews/[reviewId]", route: review, method: "PATCH", state: chemicalState, body: { justification: "Modifié" },
    setup: async () => {
      const p = await make.chemical();
      return { id: p.id, reviewId: p.substitutionReviews[0].id };
    },
  },
  {
    name: "consent-versions/[versionId]/consent", route: consent, method: "POST", state: consentState, ok: 201,
    setup: async () => ({ versionId: (await make.consentVersion()).consentVersions[0].id }),
  },
  {
    name: "consent-versions/[versionId]/consent", route: consent, method: "DELETE", state: consentState,
    setup: async () => {
      const versionId = (await make.consentVersion()).consentVersions[0].id;
      // Chaque acteur a un consentement actif : seul le cloisonnement décide.
      await db.consentRecord.createMany({
        data: [admin, superAdmin, consultant, otherAdmin].map((u) => ({ consentVersionId: versionId, userId: u.id })),
      });
      return { versionId };
    },
  },
  ...crud("documents/[id]", document, () => id(make.document()), (p) => db.document.findUnique({ where: { id: p.id } }), { title: "Modifié" }),
  ...crud("external-companies/[id]", externalCompany, () => id(make.company()), (p) => db.externalCompany.findUnique({ where: { id: p.id } }), { name: "Modifié" }),
  ...crud("processing-activities/[id]", activity, () => id(make.activity()), activityState, { name: "Modifié" }),
  { name: "aipd", route: aipd, method: "GET", setup: () => id(make.activityWithAipd()) },
  { name: "aipd", route: aipd, method: "POST", setup: () => id(make.activity()), state: activityState, body: { necessity: "x" }, ok: 201 },
  { name: "aipd", route: aipd, method: "PATCH", setup: () => id(make.activityWithAipd()), state: activityState, body: { necessity: "Modifié" } },
  { name: "processing-activities/consent-versions", route: consentVersions, method: "GET", setup: () => id(make.activity()) },
  { name: "processing-activities/consent-versions", route: consentVersions, method: "POST", setup: () => id(make.activity()), state: activityState, body: { title: "Version", content: "Texte" }, ok: 201 },
  ...crud("incidents/[id]", incident, newIncident, incidentState, { title: "Modifié" }),
  { name: "investigations", route: investigations, method: "GET", setup: newIncident },
  { name: "investigations", route: investigations, method: "POST", setup: newIncident, state: incidentState, body: {}, ok: 201 },
  ...crud("investigations/[investigationId]", investigation, newInvestigation, incidentState, { findings: "Modifié" }),
  ...crud(
    "job-requirements/[id]", jobRequirement,
    async () => {
      const s = await make.skill();
      return id(db.jobRequirement.create({ data: { ...own(), jobTitle: SECRET, skillId: s.id } }));
    },
    (p) => db.jobRequirement.findUnique({ where: { id: p.id } })
  ),
  ...crud("job-risk-sheets/[id]", jobRiskSheet, () => id(make.jobRiskSheet()), (p) => db.jobRiskSheet.findUnique({ where: { id: p.id } }), { jobTitle: "Modifié" }),
  ...crud("non-conformities/[id]", nonConformity, newNc, ncState, { title: "Modifié" }),
  { name: "capa-actions", route: capaActions, method: "POST", setup: newNc, state: ncState, body: { description: "Nouvelle action" }, ok: 201 },
  {
    name: "capa-actions/[actionId]", route: capaAction, method: "PATCH", state: ncState, body: { status: "TODO" },
    setup: async () => {
      const nc = await make.nonConformity();
      return { id: nc.id, actionId: nc.capaActions[0].id };
    },
  },
  { name: "effectiveness-review", route: effectiveness, method: "POST", setup: newNc, state: ncState, body: { verdict: "EFFECTIVE" } },
  ...crud(
    "prevention-plans/[id]", preventionPlan,
    async () => {
      const c = await make.company();
      return id(db.preventionPlan.create({ data: { ...own(), externalCompanyId: c.id, title: SECRET, startDate: new Date() } }));
    },
    (p) => db.preventionPlan.findUnique({ where: { id: p.id } }),
    { title: "Modifié" }
  ),
  { name: "regulation/[id]", route: regulation, method: "PATCH", setup: () => id(make.regulation()), state: (p) => db.regulation.findUnique({ where: { id: p.id } }), body: { notes: "Modifié" } },
  ...crud("safety-communications/[id]", communication, () => id(make.communication()), (p) => db.safetyCommunication.findUnique({ where: { id: p.id } }), { title: "Modifié" }),
  ...crud("safety-observations/[id]", observation, () => id(make.observation()), (p) => db.safetyObservation.findUnique({ where: { id: p.id } }), { reviewComment: "Modifié" }),
  ...crud("skills/[id]", skill, () => id(make.skill()), (p) => db.skill.findUnique({ where: { id: p.id } }), { category: "Modifié" }),
  { name: "training/[id]/modules", route: modules, method: "GET", setup: newCourse },
  { name: "training/[id]/modules", route: modules, method: "POST", setup: newCourse, state: courseState, body: { title: "Module" }, ok: 201 },
  { name: "training/[id]/sessions", route: trainingSessions, method: "GET", setup: newCourse },
  { name: "training/[id]/sessions", route: trainingSessions, method: "POST", setup: newCourse, state: courseState, body: { startDate: day, endDate: day }, ok: 201 },
  {
    name: "training/[id]/sessions/[sessionId]", route: trainingSession, method: "GET",
    setup: async () => {
      const c = await make.course();
      return { id: c.id, sessionId: c.sessions[0].id };
    },
  },
  ...crud("work-permits/[id]", workPermit, () => id(make.permit()), (p) => db.workPermit.findUnique({ where: { id: p.id } }), { title: "Modifié" }),
  ...crud("worker-skills/[id]", workerSkill, newWorkerSkill, (p) => db.workerSkill.findUnique({ where: { id: p.id } }), { notes: "Modifié" }),
];

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Org ${suffix}`, slug: suffix } });
  otherOrg = await db.organization.create({ data: { name: `Autre ${suffix}`, slug: `autre-${suffix}` } });
  const user = (key: string, role: UserRole, organizationId: string | null) =>
    db.user.create({ data: { email: `${key}-${suffix}@preuvia.test`, role, organizationId } });
  admin = await user("admin", "ORG_ADMIN", org.id);
  otherAdmin = await user("other", "ORG_ADMIN", otherOrg.id);
  superAdmin = await user("super", "SUPER_ADMIN", null);
  consultant = await user("consultant", "CONSULTANT", null);
});

afterAll(async () => {
  const scope = { organizationId: { in: [org.id, otherOrg.id] } };
  const users = { in: [admin.id, otherAdmin.id, superAdmin.id, consultant.id] };
  await db.auditLog.deleteMany({ where: { OR: [scope, { userId: users }] } });
  await db.consentRecord.deleteMany({ where: { userId: users } });
  await db.consentVersion.deleteMany({ where: { processingActivity: scope } });
  await db.dataProtectionImpactAssessment.deleteMany({ where: { processingActivity: scope } });
  await db.processingActivity.deleteMany({ where: scope });
  await db.exposureAssessment.deleteMany({ where: { chemicalProduct: scope } });
  await db.safetyDataSheet.deleteMany({ where: { chemicalProduct: scope } });
  await db.substitutionReview.deleteMany({ where: { chemicalProduct: scope } });
  await db.chemicalProduct.deleteMany({ where: scope });
  await db.capaAction.deleteMany({ where: { nonConformity: scope } });
  await db.nonConformity.deleteMany({ where: scope });
  await db.safetyObservation.deleteMany({ where: scope });
  await db.investigation.deleteMany({ where: scope });
  await db.incident.deleteMany({ where: scope });
  await db.actionPlan.deleteMany({ where: scope });
  await db.audit.deleteMany({ where: scope });
  await db.auditProgram.deleteMany({ where: scope });
  await db.document.deleteMany({ where: scope });
  await db.workPermit.deleteMany({ where: scope });
  await db.preventionPlan.deleteMany({ where: scope });
  await db.externalCompany.deleteMany({ where: scope });
  await db.jobRequirement.deleteMany({ where: scope });
  await db.jobRiskSheet.deleteMany({ where: scope });
  await db.workerSkill.deleteMany({ where: scope });
  await db.skill.deleteMany({ where: scope });
  await db.safetyCommunication.deleteMany({ where: scope });
  await db.trainingModule.deleteMany({ where: { course: scope } });
  await db.trainingSession.deleteMany({ where: { course: scope } });
  await db.trainingCourse.deleteMany({ where: scope });
  await db.regulation.deleteMany({ where: { title: { contains: suffix } } });
  await db.user.deleteMany({ where: { id: users } });
  await db.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
  await db.$disconnect();
});

describe.each(cases)("$method $name", ({ route, method, setup, state, body, ok = 200 }) => {
  it.each(orgless)("refuse un compte sans organisation, sans rien écrire : %s", async (_label, user) => {
    const params = await setup();
    const before = await state?.(params);
    session.user = user();
    const res = await call(route, method, params, body);
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toMatch(/Aucune organisation|Organisation requise/);
    expect(text).not.toContain(SECRET);
    expect(await state?.(params)).toEqual(before);
  });

  it("répond 404 à une autre organisation, sans rien écrire", async () => {
    const params = await setup();
    const before = await state?.(params);
    session.user = asOtherAdmin();
    expect((await call(route, method, params, body)).status).toBe(404);
    expect(await state?.(params)).toEqual(before);
  });

  it("fonctionne normalement pour l'organisation propriétaire", async () => {
    const params = await setup();
    const before = await state?.(params);
    session.user = asAdmin();
    expect((await call(route, method, params, body)).status).toBe(ok);
    if (method !== "GET") expect(await state?.(params)).not.toEqual(before);
  });
});

describe("références secondaires vers une autre organisation", () => {
  it("refuse un enquêteur ou un incident d'escalade étranger, accepte ceux de l'organisation", async () => {
    session.user = asAdmin();
    const inv = await newInvestigation();
    expect((await call(investigation, "PATCH", inv, { leadInvestigatorId: otherAdmin.id })).status).toBe(400);
    expect((await call(investigation, "PATCH", inv, { leadInvestigatorId: admin.id })).status).toBe(200);

    const foreign = await db.incident.create({
      data: { organizationId: otherOrg.id, type: "INCIDENT", title: "Autre", description: "x", occurredAt: new Date() },
    });
    const obs = await id(make.observation());
    const escalate = (escalatedIncidentId: string) =>
      call(observation, "PATCH", obs, { status: "ESCALATED", escalatedIncidentId });
    expect((await escalate(foreign.id)).status).toBe(400);
    expect((await escalate(inv.id)).status).toBe(200);
  });
});

describe("pages de détail", () => {
  type Page = (props: { params: Promise<{ id: string }> }) => Promise<unknown>;
  const pages: [string, Page, () => Promise<Params>][] = [
    ["audit-programs/[id]", AuditProgramPage, () => id(make.auditProgram())],
    ["audits/[id]", AuditPage, () => id(make.audit())],
    ["chemical/[id]", ChemicalPage, newChemical],
    ["gdpr/register/[id]/aipd", AipdPage, () => id(make.activityWithAipd())],
    ["gdpr/register/[id]/consent", ConsentPage, () => id(make.consentVersion())],
    ["gdpr/register/[id]", ActivityPage, () => id(make.activity())],
    ["incidents/[id]", IncidentPage, newIncident],
    ["safety-observations/[id]", ObservationPage, () => id(make.observation())],
  ];

  it.each(pages)("%s : introuvable sans organisation ou pour une autre, visible pour la sienne", async (_n, page, setup) => {
    const { id: resourceId } = await setup();
    const render = () => page({ params: Promise.resolve({ id: resourceId }) });
    for (const user of [...orgless.map(([, u]) => u), asOtherAdmin]) {
      session.user = user();
      await expect(render()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    }
    session.user = asAdmin();
    expect(inspect(await render(), { depth: null })).toContain(SECRET);
  });
});

describe("réglementation : le référentiel global reste lisible", () => {
  it("un compte sans organisation voit les textes globaux, jamais ceux d'une organisation", async () => {
    const privateReg = await make.regulation();
    const globalReg = await db.regulation.create({ data: { title: `Global ${suffix}`, domain: "HSE", source: "JORF" } });
    const visible = async (user: SessionUser) => {
      session.user = user;
      const list = (await (await regulationList.GET()).json()) as { id: string }[];
      const has = (r: { id: string }) => list.some((x) => x.id === r.id);
      return {
        list: [has(globalReg), has(privateReg)],
        detail: [
          (await call(regulation, "GET", { id: globalReg.id })).status,
          (await call(regulation, "GET", { id: privateReg.id })).status,
        ],
      };
    };
    for (const [, user] of orgless) {
      expect(await visible(user())).toEqual({ list: [true, false], detail: [200, 404] });
    }
    expect(await visible(asOtherAdmin())).toEqual({ list: [true, false], detail: [200, 404] });
    expect(await visible(asAdmin())).toEqual({ list: [true, true], detail: [200, 200] });
  });
});

describe("export RGPD : droit d'accès conservé", () => {
  it("un compte sans organisation exporte ses propres traces, jamais celles d'autrui", async () => {
    await db.auditLog.createMany({
      data: [
        { userId: consultant.id, action: `OWN_${suffix}`, resource: "user" },
        { userId: admin.id, organizationId: org.id, action: `ADMIN_${suffix}`, resource: "user" },
      ],
    });
    const exported = async (user: SessionUser) => {
      session.user = user;
      const res = await rgpdExport.GET();
      expect(res.status).toBe(200);
      return (JSON.parse(await res.text()).auditLogs as { action: string }[]).map((l) => l.action);
    };
    const own = await exported(orgless[2][1]());
    expect(own).toContain(`OWN_${suffix}`);
    expect(own).not.toContain(`ADMIN_${suffix}`);
    expect(await exported(asAdmin())).toContain(`ADMIN_${suffix}`);
  });
});

it("le motif `?? undefined` sur organizationId ne réapparaît nulle part", () => {
  const found = execSync('grep -rnE "organizationId: *[A-Za-z_.?]+ *\\?\\? *undefined" app lib || true', { encoding: "utf8" });
  expect(found).toBe("");
});
