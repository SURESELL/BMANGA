import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Certificats automatiques (PREUVIA_Claude_Code_5_0.md §4) : aucune émission
// réelle sans identité/signature activée, jamais de réémission sur rejeu du
// même événement de complétion.

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { checkAndIssueCertificates } from "@/lib/academy/certificate-triggers";
import { POST as activateSignature } from "@/app/api/settings/academy-signature/[id]/activate/route";

const suffix = `test-cert-${Date.now()}`;
let org: { id: string };
let admin: { id: string };
let learner: { id: string };
let courseId: string;
let enrollmentId: string;
let moduleId: string;

function setSession(u: SessionUser | null) {
  session.user = u;
}

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Cert Org ${suffix}`, slug: `cert-org-${suffix}` } });
  admin = await db.user.create({
    data: { email: `cert-admin-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "ORG_ADMIN" },
  });
  learner = await db.user.create({
    data: { email: `cert-learner-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE", name: "Apprenant Test" },
  });

  const course = await db.trainingCourse.create({
    data: { organizationId: org.id, code: `FOR-CERT-TEST-${suffix}`, version: "1.0", title: `Cours certificat ${suffix}` },
  });
  courseId = course.id;
  const trainingModule = await db.trainingModule.create({ data: { courseId, code: "M01", title: "Module unique", order: 1 } });
  moduleId = trainingModule.id;
  const chapter = await db.trainingChapter.create({
    data: { moduleId, code: "M01C1", title: "Chapitre unique", order: 1, minutesProposed: [5], content: "Texte." },
  });

  const enrollment = await db.trainingEnrollment.create({ data: { userId: learner.id, courseId } });
  enrollmentId = enrollment.id;
  // Chapitre unique sans quiz, acquis dès sa consultation -> module et cours à 100 %.
  await db.trainingChapterProgress.create({
    data: { enrollmentId, chapterId: chapter.id, status: "COMPLETED", weight: 5, completedAt: new Date() },
  });

  const badge = await db.academyBadge.create({ data: { code: `BADGE-${suffix}`, label: "Badge test" } });
  await db.academyMission.create({ data: { courseId, code: "MISSION-TEST", title: "Mission test", scenario: {}, badgeId: badge.id } });
});

afterAll(async () => {
  await db.academyBadgeAward.deleteMany({ where: { enrollmentId } });
  await db.academyMission.deleteMany({ where: { courseId } });
  await db.academyBadge.deleteMany({ where: { code: `BADGE-${suffix}` } });
  await db.certificate.deleteMany({ where: { enrollmentId } });
  await db.certificateSignatureAsset.deleteMany({ where: { organizationId: org.id } });
  await db.trainingChapterProgress.deleteMany({ where: { enrollmentId } });
  await db.trainingEnrollment.deleteMany({ where: { id: enrollmentId } });
  await db.trainingChapter.deleteMany({ where: { moduleId } });
  await db.trainingModule.deleteMany({ where: { courseId } });
  await db.trainingCourse.deleteMany({ where: { id: courseId } });
  await db.user.deleteMany({ where: { id: { in: [admin.id, learner.id] } } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("certificats automatiques", () => {
  it("reste en file d'attente sans signature active", async () => {
    await checkAndIssueCertificates(enrollmentId);
    const cert = await db.certificate.findUnique({
      where: { enrollmentId_family_scopeKey: { enrollmentId, family: "MODULE_COMPLETION", scopeKey: moduleId } },
    });
    expect(cert?.status).toBe("QUEUED_MISSING_SIGNATURE");
    expect(cert?.pdfUrl).toBeNull();
  });

  it("est émis une fois une signature activée", async () => {
    const asset = await db.certificateSignatureAsset.create({
      data: { organizationId: org.id, version: 1, signatoryName: "Directrice Test", signatureFileUrl: "signatures/fake.png" },
    });

    setSession({ id: admin.id, organizationId: org.id, role: "ORG_ADMIN" });
    const req = new NextRequest("http://localhost/activate", { method: "POST" });
    const res = await activateSignature(req, { params: Promise.resolve({ id: asset.id }) });
    expect(res.status).toBe(200);

    await checkAndIssueCertificates(enrollmentId);
    const cert = await db.certificate.findUnique({
      where: { enrollmentId_family_scopeKey: { enrollmentId, family: "MODULE_COMPLETION", scopeKey: moduleId } },
    });
    expect(cert?.status).toBe("ISSUED");
    expect(cert?.pdfUrl).toBeTruthy();
    expect(cert?.signatureAssetId).toBe(asset.id);
  });

  it("ne réémet jamais sur un second déclenchement (idempotent)", async () => {
    const before = await db.certificate.findUniqueOrThrow({
      where: { enrollmentId_family_scopeKey: { enrollmentId, family: "MODULE_COMPLETION", scopeKey: moduleId } },
    });

    await checkAndIssueCertificates(enrollmentId);

    const after = await db.certificate.findUniqueOrThrow({
      where: { enrollmentId_family_scopeKey: { enrollmentId, family: "MODULE_COMPLETION", scopeKey: moduleId } },
    });
    expect(after.pdfUrl).toBe(before.pdfUrl);
    expect(after.issuedAt.getTime()).toBe(before.issuedAt.getTime());

    const count = await db.certificate.count({ where: { enrollmentId, family: "MODULE_COMPLETION", scopeKey: moduleId } });
    expect(count).toBe(1);
  });

  it("émet aussi le certificat de formation (cours à 100 %, sans épreuve finale)", async () => {
    const cert = await db.certificate.findUnique({
      where: { enrollmentId_family_scopeKey: { enrollmentId, family: "COURSE_COMPLETION", scopeKey: "" } },
    });
    expect(cert?.status).toBe("ISSUED");
  });

  it("décerne la distinction privée de la mission une seule fois sur preuve de complétion", async () => {
    const award = await db.academyBadgeAward.findFirst({ where: { enrollmentId, userId: learner.id } });
    expect(award).not.toBeNull();

    await checkAndIssueCertificates(enrollmentId); // rejeu : ne doit pas créer un second octroi
    const count = await db.academyBadgeAward.count({ where: { enrollmentId, userId: learner.id } });
    expect(count).toBe(1);
  });

  it("refuse l'activation d'une signature à un rôle non autorisé", async () => {
    const asset = await db.certificateSignatureAsset.create({
      data: { organizationId: org.id, version: 2, signatoryName: "Autre", signatureFileUrl: "signatures/fake2.png" },
    });
    setSession({ id: learner.id, organizationId: org.id, role: "EMPLOYEE" });
    const req = new NextRequest("http://localhost/activate", { method: "POST" });
    const res = await activateSignature(req, { params: Promise.resolve({ id: asset.id }) });
    expect(res.status).toBe(403);
  });
});
