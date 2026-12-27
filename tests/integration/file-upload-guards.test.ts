import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  commitDocumentFileUpload,
  commitDataSourceFileUpload,
  DocumentApprovedDuringUploadError,
  DataSourceDeletedDuringUploadError,
} from "@/lib/file-upload-guards";

// Trouvaille Vercel ("In-flight uploads can replace document files after
// managerial approval", 2026-12-27) : le statut n'était vérifié qu'au
// début de la requête d'upload, avant la lecture du corps multipart et le
// dépôt vers le blob (opérations lentes) — un document pouvait être
// approuvé pendant que l'upload était "en vol", puis son fichier remplacé
// par l'upload qui se terminait après coup, sans que le statut/l'approbateur
// affichés ne changent. commitDocumentFileUpload/commitDataSourceFileUpload
// revérifient désormais la condition dans la même écriture atomique
// (updateMany + where) que le commit du fichier.

const suffix = `test-upload-guards-${Date.now()}`;
let org: { id: string };
let adminId: string;

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Upload Guards Org ${suffix}`, slug: `upload-guards-org-${suffix}` } });
  const admin = await db.user.create({
    data: { email: `upload-guards-${suffix}@preuvia.test`, organizationId: org.id, role: "ORG_ADMIN", isActive: true },
  });
  adminId = admin.id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { organizationId: org.id } });
  await db.document.deleteMany({ where: { organizationId: org.id } });
  await db.dataSource.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("commitDocumentFileUpload", () => {
  let docId: string;

  afterEach(async () => {
    await db.auditLog.deleteMany({ where: { resourceId: docId } });
    await db.document.deleteMany({ where: { id: docId } });
  });

  it("commits the file when the document is not approved", async () => {
    const doc = await db.document.create({
      data: { organizationId: org.id, title: "Doc test", type: "PROCEDURE", status: "DRAFT" },
    });
    docId = doc.id;

    const result = await commitDocumentFileUpload(
      docId,
      { pathname: "documents/legit.pdf", mimeType: "application/pdf", fileSize: 1234 },
      { organizationId: org.id, userId: adminId, simulated: true }
    );

    expect(result.fileUrl).toBe("documents/legit.pdf");
  });

  it("rejects the commit, keeping the original file, when the document was approved while the upload was in flight", async () => {
    const doc = await db.document.create({
      data: {
        organizationId: org.id,
        title: "Doc test",
        type: "PROCEDURE",
        status: "APPROVED",
        fileUrl: "documents/original-approved.pdf",
        approvedAt: new Date(),
        approvedBy: adminId,
      },
    });
    docId = doc.id;

    await expect(
      commitDocumentFileUpload(
        docId,
        { pathname: "documents/attacker-replacement.pdf", mimeType: "application/pdf", fileSize: 999 },
        { organizationId: org.id, userId: adminId, simulated: true }
      )
    ).rejects.toThrow(DocumentApprovedDuringUploadError);

    const unchanged = await db.document.findUniqueOrThrow({ where: { id: docId } });
    expect(unchanged.fileUrl).toBe("documents/original-approved.pdf");

    const auditLogs = await db.auditLog.findMany({ where: { resourceId: docId } });
    expect(auditLogs).toHaveLength(0);
  });
});

describe("commitDataSourceFileUpload", () => {
  let sourceId: string;

  afterEach(async () => {
    await db.auditLog.deleteMany({ where: { resourceId: sourceId } });
    await db.dataSource.deleteMany({ where: { id: sourceId } });
  });

  it("commits the file when the source is not deleted", async () => {
    const source = await db.dataSource.create({
      data: { organizationId: org.id, origin: "INTERNAL", reference: "Source test", fingerprint: `fp-${suffix}-1` },
    });
    sourceId = source.id;

    const result = await commitDataSourceFileUpload(
      sourceId,
      { pathname: "data-sources/legit.pdf", mimeType: "application/pdf", fileSize: 1234 },
      { organizationId: org.id, userId: adminId, simulated: true }
    );

    expect(result.filePathname).toBe("data-sources/legit.pdf");
  });

  it("rejects the commit, keeping the original file, when the source was invalidated while the upload was in flight", async () => {
    const source = await db.dataSource.create({
      data: {
        organizationId: org.id,
        origin: "INTERNAL",
        reference: "Source test",
        fingerprint: `fp-${suffix}-2`,
        filePathname: "data-sources/original.pdf",
        deletedAt: new Date(),
      },
    });
    sourceId = source.id;

    await expect(
      commitDataSourceFileUpload(
        sourceId,
        { pathname: "data-sources/attacker-replacement.pdf", mimeType: "application/pdf", fileSize: 999 },
        { organizationId: org.id, userId: adminId, simulated: true }
      )
    ).rejects.toThrow(DataSourceDeletedDuringUploadError);

    const unchanged = await db.dataSource.findUniqueOrThrow({ where: { id: sourceId } });
    expect(unchanged.filePathname).toBe("data-sources/original.pdf");
  });
});
