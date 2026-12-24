import { ShieldCheck, FileQuestion } from "lucide-react";
import Link from "next/link";

export default function RootNotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center px-4 bg-gray-50">
      <div className="w-10 h-10 rounded-lg bg-[#145B8C] flex items-center justify-center mb-6">
        <ShieldCheck className="w-5 h-5 text-white" />
      </div>
      <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
        <FileQuestion className="w-7 h-7 text-gray-400" />
      </div>
      <h1 className="text-lg font-semibold text-gray-900">Page introuvable</h1>
      <p className="text-sm text-gray-500 mt-1 max-w-md">Cette page n&apos;existe pas.</p>
      <Link
        href="/login"
        className="mt-6 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
      >
        Se connecter
      </Link>
    </div>
  );
}
