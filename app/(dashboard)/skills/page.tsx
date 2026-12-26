import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { GraduationCap, PlusCircle, UserPlus, AlertTriangle, CheckCircle, Clock, ShieldOff } from "lucide-react";
import { formatDate, isOverdue, getDaysUntil } from "@/lib/utils";
import { PREUVIA_DISCLAIMER } from "@/types";
import Link from "next/link";
import { ValidateWorkerSkillButton } from "./ValidateWorkerSkillButton";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";

export const metadata = { title: "Compétences & habilitations" };

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<{ skillsPage?: string; reqsPage?: string; assignPage?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const currentUserId = session.user.id;
  const sp = await searchParams;
  const skillsPageNum = parsePage(sp.skillsPage);
  const reqsPageNum = parsePage(sp.reqsPage);
  const assignPageNum = parsePage(sp.assignPage);
  const where = { organizationId: orgId ?? "__none__" };

  const [
    skills, skillsTotal,
    workerSkills, assignTotal,
    jobRequirements, reqsTotal,
    pendingValidations, expiringSoon, expired,
  ] = orgId
    ? await Promise.all([
        db.skill.findMany({ where, orderBy: { name: "asc" }, ...paginationArgs(skillsPageNum) }),
        db.skill.count({ where }),
        db.workerSkill.findMany({
          where,
          include: {
            skill: { select: { name: true, requiresValidator: true } },
            user: { select: { name: true, email: true } },
            validator: { select: { name: true } },
          },
          orderBy: { expiresAt: "asc" },
          ...paginationArgs(assignPageNum),
        }),
        db.workerSkill.count({ where }),
        db.jobRequirement.findMany({
          where,
          include: { skill: { select: { name: true } } },
          orderBy: { jobTitle: "asc" },
          ...paginationArgs(reqsPageNum),
        }),
        db.jobRequirement.count({ where }),
        db.workerSkill.count({ where: { ...where, status: "PENDING_VALIDATION" } }),
        db.workerSkill.count({ where: { ...where, status: "VALID", expiresAt: { gte: new Date(), lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } } }),
        db.workerSkill.count({ where: { ...where, OR: [{ status: "EXPIRED" }, { expiresAt: { lt: new Date() } }] } }),
      ])
    : [[], 0, [], 0, [], 0, 0, 0, 0];
  const skillsPageCount = computeTotalPages(skillsTotal);
  const reqsPageCount = computeTotalPages(reqsTotal);
  const assignPageCount = computeTotalPages(assignTotal);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Compétences & habilitations</h1>
          <p className="text-sm text-gray-500 mt-1">Matrice de compétences, exigences par poste et suivi des habilitations</p>
        </div>
        <div className="flex gap-2">
          <Link href="/skills/assign/new" className="flex items-center gap-2 border border-gray-300 text-gray-700 px-3 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
            <UserPlus className="w-4 h-4" /> Attribuer
          </Link>
          <Link href="/skills/new" className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors">
            <PlusCircle className="w-4 h-4" /> Nouvelle compétence
          </Link>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800">{PREUVIA_DISCLAIMER}</p>
        </div>
      </div>

      {(pendingValidations > 0 || expiringSoon > 0 || expired > 0) && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-orange-600 mt-0.5 shrink-0" />
            <div className="text-sm text-orange-800">
              {pendingValidations > 0 && <span className="font-medium">{pendingValidations} habilitation{pendingValidations > 1 ? "s" : ""} en attente de validation. </span>}
              {expiringSoon > 0 && <span className="font-medium">{expiringSoon} expire{expiringSoon > 1 ? "nt" : ""} dans 30 jours. </span>}
              {expired > 0 && <span className="font-medium">{expired} expirée{expired > 1 ? "s" : ""} ou périmée{expired > 1 ? "s" : ""}. </span>}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Compétences au catalogue" value={skillsTotal} color="blue" />
        <Stat label="En attente de validation" value={pendingValidations} color="orange" />
        <Stat label="Expirent bientôt" value={expiringSoon} color="orange" />
        <Stat label="Expirées / révoquées" value={expired} color="red" />
      </div>

      {/* Catalogue des compétences */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Catalogue des compétences et habilitations</h2>
          <span className="text-xs text-gray-500">{skillsTotal} entrées</span>
        </div>
        {skills.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <GraduationCap className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucune compétence définie</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Compétence</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Catégorie</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Validité</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Validateur distinct requis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {skills.map((skill) => (
                <tr key={skill.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                        <GraduationCap className="w-3.5 h-3.5 text-[#145B8C]" />
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{skill.name}</p>
                        {skill.description && <p className="text-xs text-gray-400">{skill.description}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-600 hidden md:table-cell">{skill.category ?? "—"}</td>
                  <td className="px-4 py-3 text-gray-600 hidden lg:table-cell">
                    {skill.validityMonths ? `${skill.validityMonths} mois` : "Sans expiration"}
                  </td>
                  <td className="px-4 py-3">
                    {skill.requiresValidator ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">Oui</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-600">Non</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
        <Pagination
          currentPage={skillsPageNum}
          totalPages={skillsPageCount}
          basePath="/skills"
          pageParam="skillsPage"
          searchParams={{ reqsPage: sp.reqsPage, assignPage: sp.assignPage }}
        />
      </div>

      {/* Exigences par poste */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Exigences de compétences par poste</h2>
          <span className="text-xs text-gray-500">{reqsTotal} exigences</span>
        </div>
        {jobRequirements.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-gray-400 text-sm">Aucune exigence définie</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Poste</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Compétence requise</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Obligatoire</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {jobRequirements.map((jr) => (
                <tr key={jr.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-900">{jr.jobTitle}</td>
                  <td className="px-4 py-3 text-gray-600">{jr.skill.name}</td>
                  <td className="px-4 py-3">
                    {jr.mandatory ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Obligatoire</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-600">Recommandée</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
        <Pagination
          currentPage={reqsPageNum}
          totalPages={reqsPageCount}
          basePath="/skills"
          pageParam="reqsPage"
          searchParams={{ skillsPage: sp.skillsPage, assignPage: sp.assignPage }}
        />
      </div>

      {/* Habilitations attribuées */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Compétences et habilitations attribuées</h2>
          <span className="text-xs text-gray-500">{assignTotal} attributions</span>
        </div>
        {workerSkills.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <ShieldOff className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucune attribution enregistrée</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Collaborateur</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Compétence</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Expiration</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Validée par</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {workerSkills.map((ws) => {
                const overdue = ws.expiresAt && isOverdue(ws.expiresAt);
                const soon = ws.status === "VALID" && ws.expiresAt && !overdue && getDaysUntil(ws.expiresAt) <= 30;
                const effectiveStatus = overdue && ws.status === "VALID" ? "EXPIRED" : ws.status;
                return (
                  <tr key={ws.id} className={`hover:bg-gray-50 transition-colors ${overdue ? "bg-red-50/30" : ""}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{ws.user.name}</p>
                      <p className="text-xs text-gray-400">{ws.user.email}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{ws.skill.name}</td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      {ws.expiresAt ? (
                        <div className="flex items-center gap-1">
                          {overdue ? <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" /> :
                           soon ? <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" /> :
                           <CheckCircle className="w-3.5 h-3.5 text-green-500 shrink-0" />}
                          <span className={`text-xs ${overdue ? "text-red-600 font-semibold" : soon ? "text-orange-600" : "text-gray-600"}`}>
                            {formatDate(ws.expiresAt)}
                          </span>
                        </div>
                      ) : <span className="text-gray-400 text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={effectiveStatus} />
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs hidden md:table-cell">
                      {ws.validator?.name ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {ws.status === "PENDING_VALIDATION" && (
                        <ValidateWorkerSkillButton
                          workerSkillId={ws.id}
                          disabled={ws.createdBy === currentUserId}
                          disabledReason={ws.createdBy === currentUserId ? "Le déclarant ne peut pas valider lui-même" : undefined}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        )}
        <Pagination
          currentPage={assignPageNum}
          totalPages={assignPageCount}
          basePath="/skills"
          pageParam="assignPage"
          searchParams={{ skillsPage: sp.skillsPage, reqsPage: sp.reqsPage }}
        />
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    VALID: { label: "Validée", cls: "bg-green-100 text-green-700" },
    PENDING_VALIDATION: { label: "En attente", cls: "bg-orange-100 text-orange-700" },
    EXPIRED: { label: "Expirée", cls: "bg-red-100 text-red-700" },
    REVOKED: { label: "Révoquée", cls: "bg-gray-200 text-gray-600" },
  };
  const { label, cls } = map[status] ?? { label: status, cls: "bg-gray-100 text-gray-600" };
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cls}`}>{label}</span>;
}

function Stat({ label, value, color }: { label: string; value: number; color: "blue" | "orange" | "red" }) {
  const colors = { blue: "text-[#145B8C]", orange: "text-orange-600", red: "text-red-600" };
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 text-center">
      <p className={`text-2xl font-bold ${colors[color]}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}
