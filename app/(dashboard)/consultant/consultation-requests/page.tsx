import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getUserConsultancyWorkspaceId } from "@/lib/consultant/access";
import { ConsultationRequestsBoard } from "./ConsultationRequestsBoard";

export const metadata = { title: "Demandes de rendez-vous" };

export default async function ConsultationRequestsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const role = (session.user as { role?: string }).role;
  if (role !== "CONSULTANT" && role !== "SUPER_ADMIN") redirect("/dashboard");

  const workspaceId = await getUserConsultancyWorkspaceId(session.user.id);
  if (!workspaceId) {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 text-sm text-amber-800">
          Aucun cabinet consultant n&apos;est associé à votre compte.
        </div>
      </div>
    );
  }

  const requests = await db.consultationRequest.findMany({
    where: { consultancyWorkspaceId: workspaceId },
    include: { organization: { select: { id: true, name: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  const serialized = requests.map((r) => ({
    id: r.id,
    organizationName: r.organization.name,
    status: r.status,
    meetingMode: r.meetingMode,
    proposedSlots: r.proposedSlots as string[],
    durationMinutes: r.durationMinutes,
    context: r.context,
    scheduledAt: r.scheduledAt ? r.scheduledAt.toISOString() : null,
    declineReason: r.declineReason,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Demandes de rendez-vous</h1>
        <p className="text-sm text-gray-500 mt-1">
          Relances de fin de mandat — confirmez ou déclinez les demandes de vos clients.
        </p>
      </div>
      <ConsultationRequestsBoard initialRequests={serialized} />
    </div>
  );
}
