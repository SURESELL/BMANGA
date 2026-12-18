"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import Link from "next/link";

interface Skill {
  id: string;
  name: string;
  requiresValidator: boolean;
}

interface OrgUser {
  id: string;
  name: string | null;
  email: string;
}

export function AssignSkillForm({ skills, users }: { skills: Skill[]; users: OrgUser[] }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedSkillId, setSelectedSkillId] = useState(skills[0]?.id ?? "");

  const selectedSkill = skills.find((s) => s.id === selectedSkillId);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);

    const body: Record<string, unknown> = {
      userId: fd.get("userId"),
      skillId: fd.get("skillId"),
      level: fd.get("level") || undefined,
      notes: fd.get("notes") || undefined,
    };

    const obtainedAt = fd.get("obtainedAt") as string;
    if (obtainedAt) body.obtainedAt = new Date(obtainedAt).toISOString();

    const expiresAt = fd.get("expiresAt") as string;
    if (expiresAt) body.expiresAt = new Date(expiresAt).toISOString();

    try {
      const res = await fetch("/api/worker-skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error?.message ?? data.error ?? "Erreur lors de l'attribution");
      } else {
        router.push("/skills");
        router.refresh();
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
          <UserPlus className="w-4 h-4 text-[#145B8C]" />
        </div>
        <p className="text-sm font-medium text-gray-700">Attribution</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Collaborateur <span className="text-red-500">*</span>
          </label>
          <select
            name="userId"
            required
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
          >
            <option value="">Sélectionner...</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name ?? u.email}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Compétence <span className="text-red-500">*</span>
          </label>
          <select
            name="skillId"
            required
            value={selectedSkillId}
            onChange={(e) => setSelectedSkillId(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
          >
            {skills.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Niveau</label>
          <input
            name="level"
            placeholder="Ex: Confirmé, Initial"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date d&apos;obtention</label>
          <input
            name="obtainedAt"
            type="date"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date d&apos;expiration</label>
          <input
            name="expiresAt"
            type="date"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
          <textarea
            name="notes"
            rows={2}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
          />
        </div>

        {selectedSkill?.requiresValidator && (
          <div className="md:col-span-2 flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p className="text-sm text-blue-800">
              Cette compétence nécessite une validation par une personne distincte de vous-même avant d&apos;être
              considérée acquise. Elle apparaîtra &quot;En attente de validation&quot; jusque-là.
            </p>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-3 pt-2">
        <Link href="/skills" className="px-4 py-2.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
          Annuler
        </Link>
        <button
          type="submit"
          disabled={loading}
          className="bg-[#145B8C] text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
        >
          {loading ? "Enregistrement..." : "Attribuer"}
        </button>
      </div>
    </form>
  );
}
