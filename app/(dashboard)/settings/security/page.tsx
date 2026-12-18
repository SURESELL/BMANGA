import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { MfaSettings } from "./MfaSettings";

export const metadata = { title: "Sécurité" };

const MFA_REQUIRED_ROLES = new Set(["ORG_ADMIN", "SUPER_ADMIN"]);

export default async function SecuritySettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const role = (session.user as { role?: string }).role ?? "";
  const mfaEnabled = !!(session.user as { mfaEnabled?: boolean }).mfaEnabled;
  const mfaRequired = MFA_REQUIRED_ROLES.has(role) && !mfaEnabled;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/settings" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sécurité</h1>
          <p className="text-sm text-gray-500 mt-0.5">Double authentification de votre compte</p>
        </div>
      </div>

      {mfaRequired && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
          <p className="text-sm font-semibold text-amber-900">Activation obligatoire pour votre rôle</p>
          <p className="text-xs text-amber-800 mt-1">
            Les comptes administrateurs doivent activer la double authentification pour continuer à utiliser
            l&apos;application. Le reste de l&apos;application reste inaccessible tant que ce n&apos;est pas fait.
          </p>
        </div>
      )}

      <MfaSettings initialMfaEnabled={mfaEnabled} />
    </div>
  );
}
