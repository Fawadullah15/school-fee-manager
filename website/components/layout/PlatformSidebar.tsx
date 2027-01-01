"use client";

/**
 * Quantum AI Platform Control sidebar — the Super Admin's own
 * shell, deliberately distinct from the distributed school
 * software: dark navy Quantum AI branding, platform items only
 * (schools, demo leads, support, audit), no school daily
 * modules. School software is reached only through the clear
 * mode switch at the bottom.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Crown, LifeBuoy, LogOut, Plus, School, ScrollText, ShieldCheck, Sparkles } from "lucide-react";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { readSchoolContext } from "@/lib/platform-mode";

export type PlatformTab = "schools" | "leads" | "tickets" | "audit";

export interface PlatformSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  tab: PlatformTab;
  onTab: (tab: PlatformTab) => void;
  onCreateSchool: () => void;
}

export const PlatformSidebar: React.FC<PlatformSidebarProps> = ({
  isOpen = false, onClose, tab, onTab, onCreateSchool,
}) => {
  const { tl } = useLanguage();
  const { user, logout } = useAuth();
  const [contextName, setContextName] = useState("");
  useEffect(() => {
    setContextName(readSchoolContext(window.localStorage)?.name || "");
  }, []);

  const items: { id: PlatformTab; label: string; icon: React.ElementType }[] = [
    { id: "schools", label: tl("Schools"), icon: Building2 },
    { id: "leads", label: tl("Demo leads"), icon: Sparkles },
    { id: "tickets", label: tl("Support tickets"), icon: LifeBuoy },
    { id: "audit", label: tl("Audit log"), icon: ScrollText },
  ];

  return (
    <>
      {isOpen && <button type="button" className="sidebar-scrim" aria-label={tl("Close navigation menu")} onClick={onClose} />}
      <aside className={`app-sidebar platform-sidebar${isOpen ? " open" : ""}`} aria-label={tl("Platform Control")}>
        <div className="platform-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_Q_DATA_URI} alt="" width={52} height={52} />
          <div className="platform-brand-text">
            <div className="platform-brand-name">Quantum AI</div>
            <div className="platform-brand-sub">{tl("Super Admin")}</div>
            <div className="platform-brand-mode">{tl("Platform Control")}</div>
          </div>
        </div>
        <div className="platform-owner-badge">
          <ShieldCheck size={17} aria-hidden="true" />
          <span>{tl("Owner only. Schools cannot enter here.")}</span>
        </div>
        <nav className="sidebar-nav platform-nav">
          <div className="platform-nav-head">{tl("Platform")}</div>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`platform-nav-item${tab === item.id ? " active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => { onTab(item.id); onClose?.(); }}
            >
              <item.icon size={22} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="platform-nav-item platform-nav-create"
            onClick={() => { onCreateSchool(); onClose?.(); }}
          >
            <Plus size={22} aria-hidden="true" />
            <span>{tl("Create school")}</span>
          </button>
          <div className="platform-nav-head">{tl("Distributed school software")}</div>
          <p className="platform-nav-note">
            {tl("Each school has its own separate system. Open one school to view it in school mode.")}
          </p>
          <Link href="/dashboard" className="platform-nav-item" onClick={onClose}>
            <School size={22} aria-hidden="true" />
            <span>{contextName ? `${tl("Open school software")}: ${contextName}` : tl("Open school software")}</span>
          </Link>
        </nav>
        <div className="platform-footer">
          <Crown size={19} aria-hidden="true" />
          <div>
            <div className="platform-footer-name">{user?.name || tl("Super Admin")}</div>
            <div className="platform-footer-role">{tl("Platform owner")}</div>
          </div>
          <button type="button" className="platform-footer-logout" aria-label={tl("Logout")} title={tl("Logout")}
            onClick={async () => { await logout(); window.location.href = "/login"; }}>
            <LogOut size={19} aria-hidden="true" />
          </button>
        </div>
      </aside>
    </>
  );
};
