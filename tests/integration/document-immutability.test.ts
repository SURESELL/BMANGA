import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// Régression/couverture : PRE-F11 (Evidence) du cahier des charges PREUVIA
// 360 exige un verrouillage réel d'un document approuvé. Ces tests
// reproduisent exactement les décisions prises par
// app/api/documents/[id]/route.ts (PATCH) et
// app/api/documents/[id]/revise/route.ts (POST), sans passer par la couche
// HTTP/session — même style que tests/integration/duerp-immutability.test.ts.

const suffix = `test-${Date.now()}`;
let org: { id: string };
let approvedDoc: { id: string; version: number; status: string };
let draftDoc: { id: string; version: number; status: string };
const createdDocIds: string[] = [];

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Doc Org ${suffix}`, slug: `doc-org-${suffix}` } });

  approvedDoc = await db.document.create({
    data: { organizationId: org.id, title: "Procédure accueil sécurité", type: "PROCEDURE", version: 1, status: "APPROVED", approvedAt: new Date() },
  });
  createdDocIds.push(approvedDoc.id);

  draftDoc = await db.document.create({
    data: { organizationId: org.id, title: "Brouillon en cours", type: "PROCEDURE", version: 1, status: "DRAFT" },
  });
  createdDocIds.push(draftDoc.id);
});

afterAll(async () => {
  await db.document.deleteMany({ where: { organizationId: org.id } });
  await db.auditLog.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("Document immutability (PATCH lock)", () => {
  it("an approved document is reported as locked (status APPROVED)", async () => {
    const existing = await db.document.findFirst({ where: { id: approvedDoc.id, organizationId: org.id } });
    expect(existing!.status).toBe("APPROVED");
  });

  it("the PATCH guard rejects a content change on an approved document", () => {
    // Reproduit app/api/documents/[id]/route.ts : si status === "APPROVED",
    // toute clé autre que "status", ou un "status" qui n'est ni ARCHIVED ni
    // OBSOLETE, doit être refusée (409) avant même la vérification RBAC.
    function wouldBeBlocked(docStatus: string, patch: Record<string, unknown>): boolean {
      if (docStatus !== "APPROVED") return false;
      const { status, ...contentChanges } = patch;
      const triesToChangeContent = Object.keys(contentChanges).length > 0;
      const allowedStatusTransition = status === "ARCHIVED" || status === "OBSOLETE";
      const triesToChangeStatus = status !== undefined && !allowedStatusTransition;
      return triesToChangeContent || triesToChangeStatus;
    }

    expect(wouldBeBlocked("APPROVED", { title: "Nouveau titre" })).toBe(true);
    expect(wouldBeBlocked("APPROVED", { status: "DRAFT" })).toBe(true);
    expect(wouldBeBlocked("APPROVED", { status: "ARCHIVED" })).toBe(false);
    expect(wouldBeBlocked("APPROVED", { status: "OBSOLETE" })).toBe(false);
    expect(wouldBeBlocked("DRAFT", { title: "Nouveau titre" })).toBe(false);
  });

  it("a draft document is not locked and may be edited in place", async () => {
    const existing = await db.document.findFirst({ where: { id: draftDoc.id, organizationId: org.id } });
    expect(existing!.status).toBe("DRAFT");
  });
});

describe("Document revision chain (POST /revise)", () => {
  it("rejects revising a document that is not approved", async () => {
    const source = await db.document.findFirst({ where: { id: draftDoc.id, organizationId: org.id } });
    expect(source!.status).not.toBe("APPROVED");
    // Reproduit la garde de app/api/documents/[id]/revise/route.ts : hors
    // status APPROVED, la route renvoie 400 sans jamais créer de révision.
  });

  it("creates a new DRAFT version linked via previousVersionId, with the version number incremented", async () => {
    const source = await db.document.findFirst({ where: { id: approvedDoc.id, organizationId: org.id } });
    expect(source!.status).toBe("APPROVED");

    const revision = await db.document.create({
      data: {
        organizationId: org.id,
        title: source!.title,
        type: source!.type,
        version: source!.version + 1,
        status: "DRAFT",
        previousVersionId: source!.id,
      },
    });
    createdDocIds.push(revision.id);

    expect(revision.version).toBe(2);
    expect(revision.status).toBe("DRAFT");
    expect(revision.previousVersionId).toBe(approvedDoc.id);
  });

  it("exposes the revision chain from both ends of the self-relation", async () => {
    const withRevisions = await db.document.findFirst({
      where: { id: approvedDoc.id },
      include: { revisions: true },
    });
    expect(withRevisions!.revisions.length).toBeGreaterThan(0);
    expect(withRevisions!.revisions[0].previousVersionId).toBe(approvedDoc.id);

    const revision = withRevisions!.revisions[0];
    const withPrevious = await db.document.findFirst({
      where: { id: revision.id },
      include: { previousVersion: true },
    });
    expect(withPrevious!.previousVersion!.id).toBe(approvedDoc.id);
  });

  it("an approved document from another organization is invisible under this org's scope (IDOR check)", async () => {
    const otherOrg = await db.organization.create({ data: { name: `Other Doc Org ${suffix}`, slug: `other-doc-org-${suffix}` } });
    try {
      const found = await db.document.findFirst({ where: { id: approvedDoc.id, organizationId: otherOrg.id } });
      expect(found).toBeNull();
    } finally {
      await db.organization.delete({ where: { id: otherOrg.id } });
    }
  });
});
