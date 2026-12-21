import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { ConsultationRequestForm } from "./ConsultationRequestForm";

export const metadata = { title: "Planifier un rendez-vous" };

export default async function ConsultationRequestPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const organizationId = (session.user as { organizationId?: string }).organizationId;
  if (!organizationId) redirect("/dashboard");

  const access = await db.consultantClientAccess.findFirst({
    where: { organizationId, status: "ACTIVE" },
  });

  if (!access) {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 text-sm text-amber-800">
          Aucun mandat consultant actif n&apos;est associé à votre organisation.
        </div>
      </div>
    );
  }

  const existing = await db.consultationRequest.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  const serialized = existing.map((r) => ({
    id: r.id,
    status: r.status,
    meetingMode: r.meetingMode,
    scheduledAt: r.scheduledAt ? r.scheduledAt.toISOString() : null,
    declineReason: r.declineReason,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Planifier un rendez-vous</h1>
        <p className="text-sm text-gray-500 mt-1">
          Proposez un ou plusieurs créneaux ; votre consultant confirmera la date définitive.
        </p>
      </div>
      <ConsultationRequestForm existingRequests={serialized} />
    </div>
  );
}
