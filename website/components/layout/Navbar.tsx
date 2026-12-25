"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, AlertTriangle, RefreshCw, LogIn, LogOut, User as UserIcon } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getHealthStatus } from "@/lib/api";
import { HealthStatus } from "@/types/api";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useAuth } from "@/lib/auth-context";
import { LoginModal } from "@/components/auth/LoginModal";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { useLanguage } from "@/lib/i18n-context";
import { Languages, Menu } from "lucide-react";
import { NotificationBell } from "@/components/layout/NotificationBell";

export interface NavbarProps {
  /** Opens the mobile navigation drawer. */
  onMenuClick?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onMenuClick }) => {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const { theme } = useTheme();
  const { user, role, isAuthenticated, isInitialized, logout } = useAuth();
  const { language, toggleLanguage, t } = useLanguage();

  const checkBackendHealth = async () => {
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
      setLoading(false);
    }
  };


  useEffect(() => {
    checkBackendHealth();
    const interval = setInterval(checkBackendHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const todayFormatted = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date());

  const getPageMeta = () => {
    if (pathname.startsWith("/settings/profile")) {
      return { title: "School Profile", subtitle: "Settings • Institutional metadata & branding" };
    }
    if (pathname.startsWith("/settings/whatsapp")) {
      return { title: "WhatsApp Settings", subtitle: "Settings • Communication numbers & reminder templates" };
    }
    if (pathname.startsWith("/settings/users")) {
      return { title: "Staff & Access Control", subtitle: "Settings • Manage staff accounts & roles" };
    }
    if (pathname.startsWith("/settings/security")) {
      return { title: "Security Settings", subtitle: "Settings • Session timeout & lockout policies" };
    }
    if (pathname.startsWith("/settings/audit")) {
      return { title: "Audit Trail", subtitle: "Settings • Immutable activity log" };
    }
    if (pathname.startsWith("/settings/backup")) {
      return { title: "Backup & Restore", subtitle: "Settings • Database safety & verification" };
    }
    if (pathname.startsWith("/settings/appearance")) {
      return { title: "Appearance & Theme", subtitle: "Settings • Customize branding colors" };
    }
    if (pathname.startsWith("/settings/license")) {
      return { title: "Licensing & Identity", subtitle: "Settings • Device binding & subscription" };
    }
    if (pathname.startsWith("/roles")) {
      return { title: language === "ur" ? "کردار اور رسائی" : "Roles & Access", subtitle: language === "ur" ? "لاگ ان دیں، اساتذہ کو کلاسیں دیں" : "Give logins • Assign classes to teachers" };
    }
    if (pathname.startsWith("/chat")) {
      return { title: language === "ur" ? "والدین کے پیغامات" : "Parent Messages", subtitle: language === "ur" ? "دفتر ان باکس" : "Office inbox • Chat with parents" };
    }
    if (pathname.startsWith("/notifications")) {
      return { title: language === "ur" ? "اطلاعات" : "Notifications", subtitle: language === "ur" ? "تمام نئی خبریں ایک جگہ" : "Everything new, in one place" };
    }
    if (pathname.startsWith("/settings")) {
      return { title: "Settings", subtitle: "System Configuration & Preferences" };
    }
    if (pathname.startsWith("/students")) {
      return { title: "Students Directory", subtitle: "Student records, admissions & concessions" };
    }
    if (pathname.startsWith("/payments")) {
      return { title: "Fee Submission History", subtitle: "Transaction records, payment receipts & student ledgers" };
    }
    if (pathname.startsWith("/fee-generation")) {
      return { title: "Monthly Fee Generation", subtitle: "Batch voucher generation & carry-forward" };
    }
    if (pathname.startsWith("/dues")) {
      return { title: "Outstanding Dues", subtitle: "Arrears tracking & overdue aging brackets" };
    }
    if (pathname.startsWith("/reports")) {
      return { title: "Financial Reports", subtitle: "Collections, payment methods & reconciliations" };
    }
    if (pathname.startsWith("/sms")) {
      return { title: "SMS Notifications", subtitle: "GSM/LTE automated reminders & queue" };
    }
    if (pathname.startsWith("/whatsapp")) {
      return { title: "WhatsApp", subtitle: "Fee dues communication & message preparation" };
    }
    return { title: "School Fee Manager", subtitle: language === "ur" ? "ڈیش بورڈ اور نظام کا جائزہ" : "Dashboard & System Overview" };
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
          aria-label="Open navigation menu"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <div style={{ minWidth: 0 }}>
          <h2 className="navbar-title">{meta.title}</h2>
          <div className="navbar-subtitle">{meta.subtitle}</div>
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
          <span>{language === "ur" ? "English" : "اردو"}</span>
        </button>

        <span className="navbar-status-badge">
          {loading && !health ? (
            <Badge variant="warning" icon={<RefreshCw size={12} className="spin-animate" />}>
              Checking API...
            </Badge>
          ) : error || !health?.database_connected ? (
            <Badge
              variant="error"
              icon={<AlertTriangle size={12} />}
              style={{ cursor: "pointer" }}
              onClick={checkBackendHealth}
              title="Click to retry connection"
            >
              {language === "ur" ? "سرور آف لائن (دوبارہ کوشش)" : "Backend Offline (Retry)"}
            </Badge>
          ) : (
            <Badge variant="success" icon={<CheckCircle2 size={12} />}>
              {language === "ur" ? "نظام آن لائن ہے" : "System Online"}
            </Badge>
          )}
        </span>

        <div className="navbar-date">{todayFormatted}</div>

        {isAuthenticated && user ? <NotificationBell /> : null}

        {isAuthenticated && user ? (
          <div className="navbar-user">
            <div className="navbar-avatar" aria-hidden="true">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="navbar-user-meta">
              <span className="navbar-user-name">{user.name}</span>
              <span className="navbar-user-role">{role || "Staff"}</span>
            </div>
            <button
              type="button"
              className="navbar-logout"
              onClick={logout}
              title={t("logout")}
              aria-label={t("logout")}
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <Button variant="primary" size="sm" onClick={() => setIsLoginModalOpen(true)}>
            <LogIn size={14} aria-hidden="true" />
            <span>Staff Sign In</span>
          </Button>
        )}
      </div>

      <LoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} />
    </header>
  );
};
