import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { Award, CheckCircle2, XCircle, Download } from "lucide-react";

export const metadata = { title: "Vérification de certificat" };

/**
 * Page publique, sans authentification : un tiers qui scanne le code de
 * vérification d'un certificat PREUVIA DUERP atterrit ici. Le code
 * (`verifyCode`, un cuid aléatoire) sert déjà de protection contre
 * l'énumération — pas de compteur incrémental, pas de pagination des codes.
 */
export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  const certificate = await db.certificate.findUnique({
    where: { verifyCode: code },
    select: {
      title: true,
      issuedAt: true,
      expiresAt: true,
      pdfUrl: true,
      status: true,
      user: { select: { name: true } },
    },
  });

  const isExpired = !!certificate?.expiresAt && new Date(certificate.expiresAt) < new Date();

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl shadow-sm p-8 text-center">
        {!certificate ? (
          <>
            <XCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h1 className="text-xl font-bold text-gray-900">Code invalide</h1>
            <p className="text-sm text-gray-500 mt-2">
              Ce code de vérification ne correspond à aucun certificat PREUVIA DUERP.
            </p>
          </>
        ) : (
          <>
            <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 ${isExpired ? "bg-gray-100" : "bg-green-100"}`}>
              {isExpired ? <Award className="w-7 h-7 text-gray-400" /> : <CheckCircle2 className="w-7 h-7 text-green-600" />}
            </div>
            <h1 className="text-xl font-bold text-gray-900">
              {isExpired ? "Certificat authentique (expiré)" : "Certificat authentique"}
            </h1>
            <p className="text-sm text-gray-500 mt-1">Délivré par PREUVIA DUERP</p>

            <div className="mt-6 text-left space-y-3 border-t border-gray-100 pt-6">
              <div>
                <p className="text-xs text-gray-400">Titulaire</p>
                <p className="font-medium text-gray-900">{certificate.user.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">Formation</p>
                <p className="font-medium text-gray-900">{certificate.title}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">Délivré le</p>
                <p className="font-medium text-gray-900">{formatDate(certificate.issuedAt)}</p>
              </div>
              {certificate.expiresAt && (
                <div>
                  <p className="text-xs text-gray-400">{isExpired ? "Expiré le" : "Valide jusqu'au"}</p>
                  <p className={`font-medium ${isExpired ? "text-red-600" : "text-gray-900"}`}>{formatDate(certificate.expiresAt)}</p>
                </div>
              )}
            </div>

            {certificate.pdfUrl && certificate.status === "ISSUED" && (
              <a
                href={`/api/verify/${code}/file`}
                download
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#145B8C] border border-[#145B8C] px-4 py-2 rounded-lg hover:bg-blue-50 transition-colors"
              >
                <Download className="w-4 h-4" /> Télécharger le PDF
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}
