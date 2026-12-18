import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AssignSkillForm } from "./AssignSkillForm";

export const metadata = { title: "Attribuer une compétence" };

export default async function AssignSkillPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;

  const [skills, users] = await Promise.all([
    orgId ? db.skill.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }) : [],
    orgId
      ? db.user.findMany({
          where: { organizationId: orgId, isActive: true, deletedAt: null },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
        })
      : [],
  ]);

  if (skills.length === 0) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/skills" className="text-gray-500 hover:text-gray-700 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">Attribuer une compétence</h1>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-6 text-sm text-gray-500">
          Aucune compétence au catalogue. <Link href="/skills/new" className="text-[#145B8C] font-medium">Créez-en une d&apos;abord</Link>.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/skills" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Attribuer une compétence</h1>
          <p className="text-sm text-gray-500 mt-0.5">Déclarer qu&apos;un collaborateur possède une compétence ou une habilitation</p>
        </div>
      </div>

      <AssignSkillForm skills={skills} users={users} />
    </div>
  );
}
