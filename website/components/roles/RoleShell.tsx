"use client";

/**
 * Shared role shell (R3+R5): one frame for Teacher / Student /
 * Parent — Mono Pastel, desktop side nav, mobile bottom nav with a
 * "More" sheet, Urdu RTL via logical CSS, 44px+ targets, skeleton
 * and empty-state primitives. Admin keeps its existing AppShell.
 */
import React, { useState } from "react";
import { GraduationCap, Languages, LogOut, MoreHorizontal, X } from "lucide-react";
import { useLanguage, languageToggleLabel } from "@/lib/i18n-context";
import { roleT } from "@/lib/role-i18n";

export type RoleTab = {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
};

export function RoleShell({
  schoolName,
  roleLabel,
  userName,
  tabs,
  activeTab,
  onTabChange,
  onSignOut,
  demo,
  children,
}: {
  schoolName: string;
  roleLabel: string;
  userName?: string;
  tabs: RoleTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  onSignOut: () => void;
  demo?: boolean;
  children: React.ReactNode;
}) {
  const { language, toggleLanguage , tl, tlf } = useLanguage();
  const t = roleT(language);
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = tabs.slice(0, 4);
  const overflow = tabs.slice(4);
  const overflowActive = overflow.some((tab) => tab.id === activeTab);

  const pick = (id: string) => {
    setMoreOpen(false);
    onTabChange(id);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="role-shell">
      {demo && <div className="role-demo-banner">{t("demoBanner")}</div>}
      <header className="role-topbar">
        <div className="role-brand">
          <span className="role-brand-mark" aria-hidden="true">
            <GraduationCap size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="role-brand-name">{schoolName || tl("School Fee Manager")}</div>
            <div className="role-brand-sub">
              {roleLabel}
              {userName ? ` · ${userName}` : ""}
            </div>
          </div>
        </div>
        <div className="role-top-actions">
          <button
            type="button"
            className="role-icon-btn"
            onClick={toggleLanguage}
            aria-label={language === "ur" ? tl("Switch to English") : "Switch to Urdu"}
          >
            <Languages size={18} aria-hidden="true" />
            {languageToggleLabel(language)}
          </button>
          <button type="button" className="role-icon-btn" onClick={onSignOut} aria-label={t("signOut")}>
            <LogOut size={18} aria-hidden="true" />
            <span className="role-signout-label">{t("signOut")}</span>
          </button>
        </div>
      </header>

      <div className="role-body">
        <nav className="role-nav" aria-label={roleLabel}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`role-nav-item${tab.id === activeTab ? " active" : ""}`}
              aria-current={tab.id === activeTab ? "page" : undefined}
              onClick={() => pick(tab.id)}
            >
              <tab.icon size={20} aria-hidden="true" />
              {tl(String(tab.label ?? ""))}
              {!!tab.badge && <span className="role-nav-badge">{tab.badge}</span>}
            </button>
          ))}
        </nav>
        <main className="role-main" id="main-content">
          {children}
        </main>
      </div>

      <nav className="role-bottomnav" aria-label={roleLabel}>
        {primary.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`role-bottom-item${tab.id === activeTab ? " active" : ""}`}
            aria-current={tab.id === activeTab ? "page" : undefined}
            onClick={() => pick(tab.id)}
          >
            <tab.icon size={22} aria-hidden="true" />
            {tl(String(tab.label ?? ""))}
            {!!tab.badge && <span className="role-bottom-badge">{tab.badge}</span>}
          </button>
        ))}
        {overflow.length > 0 && (
          <button
            type="button"
            className={`role-bottom-item${overflowActive ? " active" : ""}`}
            aria-haspopup="dialog"
            onClick={() => setMoreOpen(true)}
          >
            <MoreHorizontal size={22} aria-hidden="true" />
            {t("more")}
          </button>
        )}
      </nav>

      {moreOpen && (
        <div className="role-sheet-scrim" role="dialog" aria-modal="true" aria-label={t("more")}>
          <div className="role-sheet">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>{t("more")}</strong>
              <button type="button" className="role-icon-btn" onClick={() => setMoreOpen(false)} aria-label={t("close")}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {overflow.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`role-nav-item${tab.id === activeTab ? " active" : ""}`}
                onClick={() => pick(tab.id)}
              >
                <tab.icon size={20} aria-hidden="true" />
                {tl(String(tab.label ?? ""))}
                {!!tab.badge && <span className="role-nav-badge">{tab.badge}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function RoleHero({
  tone,
  title,
  subtitle,
  children,
}: {
  tone: "mint" | "blue" | "lavender";
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={`role-hero role-hero--${tone}`}>
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

export function RoleSkeleton({ lines = 4 }: { lines?: number }) {
  const { language } = useLanguage();
  return (
    <div className="role-skeleton" role="status" aria-label={roleT(language)("loading")}>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="role-skel-line" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}

export function RoleEmpty({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: React.ElementType;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="role-empty">
      <span className="icon-badge icon-badge--lavender">
        <Icon size={24} aria-hidden="true" />
      </span>
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {action && <div style={{ marginTop: "0.9rem" }}>{action}</div>}
    </div>
  );
}

/** Calm empty state for features whose backend endpoint is not live yet. */
export function RoleComingSoon({ icon }: { icon: React.ElementType }) {
  const { language } = useLanguage();
  const t = roleT(language);
  return <RoleEmpty icon={icon} title={t("comingSoonTitle")} body={t("comingSoonBody")} />;
}

export function RoleStat({
  icon: Icon,
  tone,
  value,
  label,
  onClick,
}: {
  icon: React.ElementType;
  tone: "green" | "blue" | "pink" | "lavender" | "amber" | "mint";
  value: React.ReactNode;
  label: string;
  onClick?: () => void;
}) {
  const { tl, tlf } = useLanguage();
  const inner = (
    <>
      <span className={`icon-badge icon-badge--${tone}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
      <div className="role-stat-value">{value}</div>
      <div className="role-stat-label">{tl(String(label ?? ""))}</div>
    </>
  );
  return onClick ? (
    <button type="button" className="role-card role-stat" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="role-card role-stat">{inner}</div>
  );
}

export function StatusChip({ status }: { status?: string | null }) {
  const { language , tl, tlf } = useLanguage();
  const t = roleT(language);
  const s = (status || "").toLowerCase();
  const map: Record<string, { cls: string; label: string }> = {
    present: { cls: "green", label: t("present") },
    paid: { cls: "green", label: t("paid") },
    approved: { cls: "green", label: t("approved") },
    checked: { cls: "green", label: t("checked") },
    absent: { cls: "pink", label: t("absent") },
    unpaid: { cls: "pink", label: t("due") },
    rejected: { cls: "pink", label: t("rejected") },
    overdue: { cls: "pink", label: t("overdue") },
    leave: { cls: "amber", label: t("onLeave") },
    pending: { cls: "amber", label: t("pending") },
    partial: { cls: "amber", label: t("balance") },
    submitted: { cls: "blue", label: t("submitted") },
    cancelled: { cls: "grey", label: t("cancelled") },
    late: { cls: "amber", label: t("late") },
  };
  const hit = map[s] || { cls: "grey", label: status || "—" };
  return <span className={`role-chip role-chip--${hit.cls}`}>{tl(String(hit.label ?? ""))}</span>;
}

export function RoleLogin({
  tone,
  roleLabel,
  heroTitle,
  heroSub,
  features,
  error,
  busy,
  onSubmit,
  children,
}: {
  tone: "mint" | "blue" | "lavender";
  roleLabel: string;
  heroTitle: string;
  heroSub: string;
  features: string[];
  error: string;
  busy: boolean;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const { language, toggleLanguage , tl, tlf } = useLanguage();
  const t = roleT(language);
  return (
    <div className="role-login-wrap">
      <header className="role-topbar">
        <div className="role-brand">
          <span className="role-brand-mark" aria-hidden="true">
            <GraduationCap size={22} />
          </span>
          <div>
            <div className="role-brand-name">{tl("School Fee Manager")}</div>
            <div className="role-brand-sub">{roleLabel}</div>
          </div>
        </div>
        <button
          type="button"
          className="role-icon-btn"
          onClick={toggleLanguage}
          aria-label={language === "ur" ? tl("Switch to English") : "Switch to Urdu"}
        >
          <Languages size={18} aria-hidden="true" />
          {languageToggleLabel(language)}
        </button>
      </header>
      <main className="role-login-main" id="main-content">
        <section className={`role-login-hero role-hero--${tone}`}>
          <span className="role-chip role-chip--grey">{roleLabel}</span>
          <h1>{heroTitle}</h1>
          <p style={{ color: "#3f444c" }}>{heroSub}</p>
          <ul className="role-feature-list">
            {features.map((f) => (
              <li key={f}>
                <span className="icon-badge icon-badge--green" style={{ width: 32, height: 32 }}>
                  ✓
                </span>
                {tl(String(f ?? ""))}
              </li>
            ))}
          </ul>
        </section>
        <form className="role-card" onSubmit={onSubmit} style={{ padding: "1.4rem" }}>
          <h2 style={{ marginBottom: "1rem" }}>{t("signIn")}</h2>
          {error && (
            <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>
              {tl(String(error ?? ""))}
            </div>
          )}
          {children}
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={busy}>
            {busy ? t("signingIn") : t("signIn")}
          </button>
          <p style={{ fontSize: "0.82rem", marginTop: "1rem" }}>{t("noLoginHelp")}</p>
          <p style={{ fontSize: "0.82rem", marginTop: "0.5rem" }}>{t("installHint")}</p>
        </form>
      </main>
    </div>
  );
}
