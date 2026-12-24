"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck, LayoutDashboard, AlertTriangle, ClipboardList,
  BookOpen, CheckSquare, FileText, BarChart3, Settings,
  Building2, Users, HardHat, Leaf, Award, CreditCard,
  ChevronDown, ChevronRight, Menu, X, FlaskConical, TrendingUp, Briefcase,
  GraduationCap, Lock, Eye, Beaker, Database
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

interface NavGroup {
  title: string;
  items: NavItem[];
  /** Groupe affiché uniquement pour ces rôles ; omis = affiché à tous. */
  roles?: string[];
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  children?: Omit<NavItem, "children">[];
  /** Élément affiché uniquement pour ces rôles ; omis = affiché à tous. */
  roles?: string[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Général",
    items: [
      { label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard },
      { label: "Organisations", href: "/organizations", icon: Building2 },
      { label: "Sites & Unités", href: "/sites", icon: Building2 },
    ],
  },
  {
    title: "HSE",
    items: [
      { label: "DUERP", href: "/duerp", icon: ShieldCheck },
      { label: "Risques", href: "/risks", icon: AlertTriangle },
      { label: "Plans d'action", href: "/action-plans", icon: ClipboardList },
      { label: "Incidents", href: "/incidents", icon: AlertTriangle },
      { label: "Remontées terrain", href: "/safety-observations", icon: Eye },
      { label: "EPI / Vérifications", href: "/epi", icon: HardHat },
      { label: "Produits chimiques", href: "/chemical", icon: Beaker },
      { label: "Entreprises extérieures", href: "/external-companies", icon: Briefcase },
      { label: "Prévention opérationnelle", href: "/prevention", icon: HardHat },
    ],
  },
  {
    title: "Formation",
    items: [
      { label: "Formations", href: "/training", icon: BookOpen },
      { label: "Compétences & habilitations", href: "/skills", icon: GraduationCap },
      { label: "Quiz", href: "/quiz", icon: CheckSquare },
      { label: "Certificats", href: "/certificates", icon: Award },
    ],
  },
  {
    title: "Qualité & Audit",
    items: [
      { label: "Audits", href: "/audits", icon: ClipboardList },
      { label: "Programmes d'audit", href: "/audit-programs", icon: ClipboardList },
      { label: "Non-conformités", href: "/non-conformities", icon: AlertTriangle },
      { label: "Qualiopi", href: "/qualiopi", icon: Award },
      { label: "HACCP / PMS", href: "/haccp", icon: FlaskConical },
    ],
  },
  {
    title: "Environnement & Réglementation",
    items: [
      { label: "Environnement / ICPE", href: "/environment", icon: Leaf },
      { label: "Réglementation", href: "/regulation", icon: FileText },
      { label: "Sources de données", href: "/data-sources", icon: Database },
      { label: "ESG / RSE", href: "/esg", icon: TrendingUp },
    ],
  },
  {
    title: "Reporting",
    items: [
      { label: "Documents", href: "/documents", icon: FileText },
      { label: "Tableaux de bord", href: "/analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Consultant",
    roles: ["CONSULTANT", "SUPER_ADMIN"],
    items: [
      { label: "Portefeuille clients", href: "/consultant", icon: Briefcase },
      { label: "Demandes de rendez-vous", href: "/consultant/consultation-requests", icon: ClipboardList },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Abonnement", href: "/billing", icon: CreditCard },
      {
        label: "Paramètres", href: "/settings", icon: Settings,
        children: [
          { label: "Profil", href: "/settings/profile", icon: Settings },
          { label: "Organisation", href: "/settings/organization", icon: Building2 },
          { label: "Registre RGPD", href: "/gdpr/register", icon: Lock },
          { label: "Utilisateurs", href: "/settings/users", icon: Users },
          { label: "Notifications", href: "/settings/notifications", icon: Settings },
          { label: "Intégrations", href: "/settings/integrations", icon: Settings },
        ],
      },
    ],
  },
  {
    title: "Super Admin PREUVIA",
    roles: ["SUPER_ADMIN"],
    items: [
      { label: "Organisations", href: "/admin/organizations", icon: Building2 },
      { label: "Cabinets consultants", href: "/admin/consultancy-workspaces", icon: Briefcase },
      { label: "Webhooks", href: "/admin/webhooks", icon: FileText },
      { label: "Journal d'audit", href: "/admin/audit-logs", icon: ClipboardList },
    ],
  },
];

export function DashboardSidebar({ role }: { role?: string }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const visibleGroups = NAV_GROUPS.filter((g) => !g.roles || (role && g.roles.includes(role)));

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Mobile toggle button */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
        aria-expanded={mobileOpen}
        className="fixed top-3 left-3 z-50 lg:hidden p-2 bg-[#145B8C] text-white rounded-lg shadow-md"
      >
        {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
      </button>

      {/* Sidebar */}
      <aside className={cn(
        "fixed lg:relative z-40 lg:z-auto h-full bg-[#0B1F33] text-white flex flex-col transition-all duration-300",
        collapsed ? "w-16" : "w-64",
        mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-white/10 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#145B8C] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          {!collapsed && <span className="font-bold text-lg tracking-tight">PREUVIA DUERP</span>}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="ml-auto hidden lg:flex text-white/40 hover:text-white transition-colors"
          >
            <ChevronRight className={cn("w-4 h-4 transition-transform", collapsed ? "" : "rotate-180")} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              {!collapsed && (
                <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-white/30">
                  {group.title}
                </p>
              )}
              {group.items
                .filter((item) => !item.roles || (role && item.roles.includes(role)))
                .map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                const childrenActive = item.children?.some((c) => pathname === c.href || pathname.startsWith(c.href + "/"));
                const expanded = active || childrenActive;
                return (
                  <div key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-2 py-2 rounded-lg text-sm transition-colors group",
                        expanded
                          ? "bg-[#145B8C] text-white"
                          : "text-white/60 hover:bg-white/10 hover:text-white"
                      )}
                      title={collapsed ? item.label : undefined}
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                      {!collapsed && item.badge && (
                        <span className="ml-auto text-xs bg-red-500 text-white px-1.5 rounded-full">
                          {item.badge}
                        </span>
                      )}
                      {!collapsed && item.children && (
                        <ChevronDown className={cn("ml-auto w-3 h-3 transition-transform", expanded ? "rotate-180" : "")} />
                      )}
                    </Link>
                    {!collapsed && item.children && expanded && (
                      <div className="ml-3 mt-0.5 space-y-0.5 border-l border-white/10 pl-3">
                        {item.children.map((child) => {
                          const childActive = pathname === child.href;
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={() => setMobileOpen(false)}
                              className={cn(
                                "flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors",
                                childActive
                                  ? "text-white bg-white/10"
                                  : "text-white/50 hover:text-white hover:bg-white/5"
                              )}
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer */}
        {!collapsed && (
          <div className="px-4 py-3 border-t border-white/10 text-xs text-white/30">
            PREUVIA DUERP v0.1 — MVP
          </div>
        )}
      </aside>
    </>
  );
}
