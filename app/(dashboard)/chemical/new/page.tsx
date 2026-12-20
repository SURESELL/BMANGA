"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Beaker } from "lucide-react";
import Link from "next/link";

const PHYSICAL_STATES: { value: string; label: string }[] = [
  { value: "SOLID", label: "Solide" },
  { value: "LIQUID", label: "Liquide" },
  { value: "GAS", label: "Gaz" },
  { value: "AEROSOL", label: "Aérosol" },
  { value: "OTHER", label: "Autre" },
];

export default function ChemicalProductNewPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);

    const hazardStatements = (fd.get("hazardStatements") as string)
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const body: Record<string, unknown> = {
      name: fd.get("name"),
      casNumber: fd.get("casNumber") || undefined,
      supplier: fd.get("supplier") || undefined,
      physicalState: fd.get("physicalState") || undefined,
      hazardStatements,
      quantityUnit: fd.get("quantityUnit") || undefined,
      storageLocation: fd.get("storageLocation") || undefined,
    };

    const quantity = fd.get("quantity") as string;
    if (quantity) body.quantity = Number(quantity);

    try {
      const res = await fetch("/api/chemical-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(typeof data.error === "string" ? data.error : "Erreur lors de la création");
      } else {
        router.push("/chemical");
        router.refresh();
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/chemical" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ajouter un produit chimique</h1>
          <p className="text-sm text-gray-500 mt-0.5">Inventaire des produits chimiques</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-lg bg-cyan-100 flex items-center justify-center">
            <Beaker className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="text-sm font-medium text-gray-700">Informations produit</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nom du produit <span className="text-red-500">*</span>
            </label>
            <input
              name="name"
              required
              placeholder="Ex: Acide chlorhydrique 10%"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">N° CAS</label>
            <input
              name="casNumber"
              placeholder="Ex: 7647-01-0"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Fournisseur</label>
            <input
              name="supplier"
              placeholder="Nom du fournisseur"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">État physique</label>
            <select
              name="physicalState"
              defaultValue="OTHER"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
            >
              {PHYSICAL_STATES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mentions de danger (phrases H)</label>
            <input
              name="hazardStatements"
              placeholder="Ex: H314, H335"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Quantité</label>
            <input
              name="quantity"
              type="number"
              min="0"
              step="any"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Unité</label>
            <input
              name="quantityUnit"
              placeholder="Ex: L, kg"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Lieu de stockage</label>
            <input
              name="storageLocation"
              placeholder="Ex: Local produits dangereux, bât. A"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{error}</div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 bg-[#145B8C] text-white py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
          >
            {loading ? "Enregistrement..." : "Enregistrer le produit"}
          </button>
          <Link
            href="/chemical"
            className="px-6 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            Annuler
          </Link>
        </div>
      </form>
    </div>
  );
}
