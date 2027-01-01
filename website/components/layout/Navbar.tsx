"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ChevronDown, Crown, LogIn, LogOut, Settings } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getHealthStatus } from "@/lib/api";
import { HealthStatus } from "@/types/api";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useAuth } from "@/lib/auth-context";
import { LoginModal } from "@/components/auth/LoginModal";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { useLanguage, PAGE_TITLE_KEYS, languageToggleLabel } from "@/lib/i18n-context";
import { Languages, Menu } from "lucide-react";
import { NotificationBell } from "@/components/layout/NotificationBell";

export interface NavbarProps {
  /** Opens the mobile navigation drawer. */
  onMenuClick?: () => void;
  /** "platform" shows Quantum AI Platform Control identity and
   *  hides school-only items (notification bell). */
  variant?: "platform" | "school";
}

export const Navbar: React.FC<NavbarProps> = ({ onMenuClick, variant = "school" }) => {
  const isPlatform = variant === "platform";
  // Static hosting serves pages at "/students/" while the prerender
  // (and every route table below) uses "/students". Normalize the
  // trailing slash so the first client render matches the
  // prerendered HTML (subtitle lookup missed -> hydration errors
  // #418/#423/#425 on subtitle routes: students/dues/reports/...).
  const router = useRouter();
  const rawPathname = usePathname();
  const pathname = rawPathname.length > 1
    ? rawPathname.replace(/\/+$/, "")
    : rawPathname;
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: MouseEvent) => { if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAccountOpen(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [accountOpen]);
  const { theme } = useTheme();
  const { user, role, isAuthenticated, isInitialized, logout } = useAuth();
  const { language, toggleLanguage, t, tl } = useLanguage();

  // One health check at a time: the 30s interval and retry clicks
  // must never stack requests or leave the badge on "Checking"
  // forever. getHealthStatus itself times out (see lib/api.ts), so
  // every check resolves to Online or Offline (Retry).
  const healthInFlight = useRef(false);
  const checkBackendHealth = async () => {
    if (healthInFlight.current) return;
    healthInFlight.current = true;
    try {
      setLoading(true);
      setError(false);
      const data = await getHealthStatus();
      setHealth(data);
    } catch (err) {
      console.warn("Backend currently unreachable:", err);
      setError(true);
      setHealth(null);
    } finally {
      healthInFlight.current = false;
      setLoading(false);
    }
  };


  useEffect(() => {
    checkBackendHealth();
    const interval = setInterval(checkBackendHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const todayFormatted = new Intl.DateTimeFormat(language === "ur" ? "ur-PK" : "en-GB", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date());

  // Page heading from the i18n dictionary for every route, so the
  // title follows English/Urdu on all admin pages (Phase 2).
  const getPageMeta = () => {
    const key = PAGE_TITLE_KEYS[pathname] ||
      PAGE_TITLE_KEYS[Object.keys(PAGE_TITLE_KEYS)
        .filter((r) => r !== "/" && pathname.startsWith(r + "/"))
        .sort((a, b) => b.length - a.length)[0] || ""];
    const subtitles: Record<string, { en: string; ur: string }> = {
      "/dashboard": { en: "Dashboard & System Overview", ur: "ڈیش بورڈ اور نظام کا جائزہ" },
      "/chat": { en: "Office inbox \u2022 Chat with parents", ur: "دفتر ان باکس" },
      "/notifications": { en: "Everything new, in one place", ur: "تمام نئی خبریں ایک جگہ" },
      "/roles": { en: "Give logins \u2022 Assign classes to teachers", ur: "لاگ ان دیں، اساتذہ کو کلاسیں دیں" },
      "/students": { en: "Student records, admissions & concessions", ur: "طلبہ کا ریکارڈ، داخلے و رعایتیں" },
      "/dues": { en: "Arrears tracking & overdue aging", ur: "بقایاجات و تاخیر کی نگرانی" },
      "/reports": { en: "Collections, payment methods & reconciliations", ur: "وصولی، ادائیگی کے طریقے و ملان" },
    };
    const sub = subtitles[pathname];
    if (isPlatform) {
      return {
        title: tl("Quantum AI Super Admin"),
        subtitle: tl("Platform Control — owner only"),
      };
    }
    return {
      title: key ? t(key) : tl("School Fee Manager"),
      subtitle: sub ? (language === "ur" ? sub.ur : sub.en)
        : pathname.startsWith("/settings") ? t("settings") : "",
    };
  };

  const meta = getPageMeta();

  return (
    <header className="app-navbar">
      {/* Mobile menu + title / context */}
      <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", minWidth: 0 }}>
        <button
          type="button"
          className="navbar-icon-btn"
          onClick={onMenuClick}
          aria-label={tl("Open navigation menu")}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <div style={{ minWidth: 0 }}>
          <h2 className="navbar-title">{meta.title}</h2>
          <div className="navbar-subtitle">{tl(String(meta.subtitle ?? ""))}</div>
        </div>
      </div>

      {/* Right status actions */}
      <div className="navbar-actions">
        <button
          type="button"
          className="navbar-pill-btn"
          onClick={toggleLanguage}
          aria-label={language === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
          title={language === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
        >
          <Languages size={15} aria-hidden="true" />
          <span>{languageToggleLabel(language)}</span>
        </button>

        {(error || (health && !health.database_connected)) && !loading ? (
          <span className="navbar-status-badge">
            <Badge
              variant="error"
              icon={<AlertTriangle size={14} />}
              style={{ cursor: "pointer" }}
              onClick={checkBackendHealth}
              title={tl("Click to retry connection")}
            >
              {language === "ur" ? "سرور آف لائن (دوبارہ کوشش)" : tl("Backend Offline (Retry)")}
            </Badge>
          </span>
        ) : null}

        <div className="navbar-date">{todayFormatted}</div>

        {!isPlatform && isAuthenticated && user ? <NotificationBell /> : null}

        {isAuthenticated && user ? (
          <div className="navbar-account" ref={accountRef}>
            <button type="button" className="navbar-user navbar-user-btn" aria-haspopup="menu"
              aria-expanded={accountOpen} aria-label={tl("Account menu")}
              onClick={() => setAccountOpen(!accountOpen)}>
              <span className="navbar-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
              <span className="navbar-user-meta">
                <span className="navbar-user-name">{user.name}</span>
                <span className="navbar-user-role">{isPlatform ? tl("Platform owner") : tl(role ? role.charAt(0).toUpperCase() + role.slice(1) : "Staff")}</span>
              </span>
              <ChevronDown size={17} aria-hidden="true" />
            </button>
            {accountOpen && (
              <div className="navbar-account-menu" role="menu">
                {isPlatform && (
                  <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); router.push("/super-admin"); }}>
                    <Crown size={18} aria-hidden="true" /> {tl("Platform Control")}
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); router.push("/settings/users"); }}>
                  <Settings size={18} aria-hidden="true" /> {tl("Settings")}
                </button>
                <button type="button" role="menuitem" onClick={async () => { setAccountOpen(false); await logout(); router.replace("/login"); }}>
                  <LogOut size={18} aria-hidden="true" /> {tl("Logout")}
                </button>
              </div>
            )}
          </div>
        ) : (
          <Button variant="primary" size="sm" onClick={() => setIsLoginModalOpen(true)}>
            <LogIn size={14} aria-hidden="true" />
            <span>{t("signIn")}</span>
          </Button>
        )}
      </div>

      <LoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} />
    </header>
  );
};
