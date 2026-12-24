import { FileQuestion } from "lucide-react";
import Link from "next/link";

export default function DashboardNotFound() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center px-4">
      <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
        <FileQuestion className="w-7 h-7 text-gray-400" />
      </div>
      <h2 className="text-lg font-semibold text-gray-900">Page introuvable</h2>
      <p className="text-sm text-gray-500 mt-1 max-w-md">
        Cette page n&apos;existe pas ou la ressource demandée a été supprimée.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
      >
        Retour au tableau de bord
      </Link>
    </div>
  );
}
