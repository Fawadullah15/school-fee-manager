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
import { Languages } from "lucide-react";

export const Navbar: React.FC = () => {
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
    return { title: "School Fee Manager", subtitle: "Dashboard & System Overview" };
  };

  const meta = getPageMeta();

  return (
    <header
      style={{
        height: "var(--navbar-height)",
        backgroundColor: "#FFFFFF",
        borderBottom: "1px solid var(--color-border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 2rem",
        position: "sticky",
        top: 0,
        zIndex: 30,
      }}
    >
      {/* Title / Context */}
      <div>
        <h2 style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--color-text)" }}>
          {meta.title}
        </h2>
        <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
          {meta.subtitle}
        </div>
      </div>

      {/* Right Status Actions */}
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        {/* Language toggle (English / Urdu RTL) */}
        <button
          type="button"
          onClick={toggleLanguage}
          aria-label={language === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
          title={language === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
          style={{
            display: "flex", alignItems: "center", gap: "0.4rem",
            padding: "0.4rem 0.7rem", borderRadius: "var(--radius-sm)",
            border: "1px solid var(--color-border)", backgroundColor: "var(--color-surface)",
            color: "var(--color-text)", fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer",
          }}
        >
          <Languages size={15} aria-hidden="true" />
          <span>{language === "ur" ? "English" : "اردو"}</span>
        </button>

        {/* Backend Status Indicator */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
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
              Backend Offline (Retry)
            </Badge>
          ) : (
            <Badge variant="success" icon={<CheckCircle2 size={12} />}>
              System Online
            </Badge>
          )}
        </div>

        {/* Date Display */}
        <div
          style={{
            fontSize: "0.8125rem",
            color: "var(--color-text-secondary)",
            paddingLeft: "0.75rem",
            borderLeft: "1px solid var(--color-border)",
          }}
        >
          {todayFormatted}
        </div>

        {/* Staff User Badge / Login Trigger */}
        {isAuthenticated && user ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.25rem 0.5rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
            }}
          >
            <div
              style={{
                width: "26px",
                height: "26px",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-primary)",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.75rem",
                fontWeight: 600,
              }}
            >
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                {user.name}
              </span>
              <span style={{ fontSize: "0.6875rem", color: "var(--color-text-secondary)" }}>
                {role || "Staff"}
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              title={t("logout")}
              aria-label={t("logout")}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                marginLeft: "0.25rem",
                color: "var(--color-text-muted)",
              }}
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsLoginModalOpen(true)}
            className="flex items-center gap-1.5"
          >
            <LogIn size={14} />
            <span>Staff Sign In</span>
          </Button>
        )}
      </div>

      {/* Staff Login Modal */}
      <LoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} />
    </header>
  );
};

