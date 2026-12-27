import { db } from "@/lib/db";

/**
 * Commits d'upload de fichier re-vérifiant, dans la même écriture atomique
 * côté base, une condition déjà contrôlée en tête de route mais qui a pu
 * changer pendant la lecture du corps multipart et le dépôt vers le blob
 * (opérations lentes, "en vol") : approbation d'un document, invalidation
 * d'une source. Sans cela, le fichier approuvé/figé pouvait être remplacé
 * pendant que l'approbation/l'invalidation avait lieu entre-temps —
 * trouvaille Vercel "In-flight uploads can replace document files after
 * managerial approval" (2026-12-27). `updateMany` + une clause `where`
 * supplémentaire fait du contrôle et de l'écriture une seule opération
 * atomique côté base, contrairement à un SELECT puis UPDATE séparés en
 * code applicatif — extrait de app/api/documents/[id]/file/route.ts et
 * app/api/data-sources/[id]/file/route.ts (qui importent lib/auth.ts, donc
 * next-auth, incompatible avec Vitest hors runtime Next) pour rester
 * testable en isolation.
 */
export class DocumentApprovedDuringUploadError extends Error {}
export class DataSourceDeletedDuringUploadError extends Error {}

export async function commitDocumentFileUpload(
  documentId: string,
  file: { pathname: string; mimeType: string; fileSize: number },
  audit: { organizationId: string; userId: string; simulated: boolean }
) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.document.updateMany({
      where: { id: documentId, status: { not: "APPROVED" } },
      data: { fileUrl: file.pathname, mimeType: file.mimeType, fileSize: file.fileSize },
    });
    if (count === 0) throw new DocumentApprovedDuringUploadError();

    const result = await tx.document.findUniqueOrThrow({ where: { id: documentId } });
    await tx.auditLog.create({
      data: {
        organizationId: audit.organizationId,
        userId: audit.userId,
        action: "UPLOAD_DOCUMENT_FILE",
        resource: "Document",
        resourceId: documentId,
        details: { pathname: file.pathname, mimeType: file.mimeType, size: file.fileSize, simulated: audit.simulated },
      },
    });
    return result;
  });
}

export async function commitDataSourceFileUpload(
  dataSourceId: string,
  file: { pathname: string; mimeType: string; fileSize: number },
  audit: { organizationId: string; userId: string; simulated: boolean }
) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.dataSource.updateMany({
      where: { id: dataSourceId, deletedAt: null },
      data: { filePathname: file.pathname, fileMimeType: file.mimeType, fileSize: file.fileSize },
    });
    if (count === 0) throw new DataSourceDeletedDuringUploadError();

    const result = await tx.dataSource.findUniqueOrThrow({ where: { id: dataSourceId } });
    await tx.auditLog.create({
      data: {
        organizationId: audit.organizationId,
        userId: audit.userId,
        action: "UPLOAD_DATA_SOURCE_FILE",
        resource: "DataSource",
        resourceId: dataSourceId,
        details: { pathname: file.pathname, mimeType: file.mimeType, size: file.fileSize, simulated: audit.simulated },
      },
    });
    return result;
  });
}
