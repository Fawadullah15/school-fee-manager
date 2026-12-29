import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

interface SettingsPageShellProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  accentColor: string;
  accentBg: string;
  tag: string;
  children: React.ReactNode;
  /** Optional right-side action buttons */
  actions?: React.ReactNode;
  /** Set true for security, users, backup, license, reset pages */
  adminOnly?: boolean;
}

export function SettingsPageShell({
  title,
  description,
  icon,
  accentColor,
  accentBg,
  tag,
  children,
  actions,
  adminOnly = false,
}: SettingsPageShellProps) {
  const { isAdmin, isViewer, isLoading: isAuthLoading } = useAuth();
  const { language, t , tl} = useLanguage();

  if (!isAuthLoading && isViewer) {
    return (
      <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "var(--color-card)", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
        <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
          <ShieldAlert size={28} />
        </div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          {t("accessRestricted")}
        </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
          {language === "ur"
            ? tl("آپ کے اکاؤنٹ کا کردار ناظر (Viewer) ہے اور آپ کو ترتیبات دیکھنے یا ترتیب دینے کی اجازت نہیں ہے۔")
            : <>{tl("Your account has a")}{' '}<strong>{tl("Viewer")}</strong>{' '}{tl("role and does not have permission to view or configure settings.")}</>}
        </p>
      </div>
    );
  }

  if (!isAuthLoading && adminOnly && !isAdmin) {
    return (
      <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "var(--color-card)", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
        <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
          <ShieldAlert size={28} />
        </div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          {translateLabel("Administrator Privileges Required", language)}
        </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
          {language === "ur"
            ? "اس ترتیب شعبے میں حساس انتظامی کنٹرول ہیں اور اس کے لیے ایڈمن اکاؤنٹ درکار ہے۔"
            : <>{tl("This configuration area contains sensitive administrative controls and requires an")}{' '}<strong>{tl("Admin")}</strong>{' '}{tl("account.")}</>}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      {/* ── Page Header Banner ── */}
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "1.5rem 1.75rem",
          position: "relative",
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(17,24,39,0.05)",
        }}
      >
        {/* Decorative rings */}
        <div style={{
          position: "absolute", top: "-50px", right: "-50px",
          width: "200px", height: "200px", borderRadius: "50%",
          border: `44px solid ${accentBg}`, pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", bottom: "-70px", right: "100px",
          width: "130px", height: "130px", borderRadius: "50%",
          border: `30px solid ${accentBg}`, pointerEvents: "none",
        }} />

        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            {/* Back link */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <Link
                href="/settings"
                style={{
                  display: "inline-flex", alignItems: "center", gap: "0.375rem",
                  fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)", minHeight: 44, padding: "0.35rem 0",
                  textDecoration: "none", letterSpacing: "0.01em",
                  transition: "color 0.15s",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = "#111827")}
                onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
              >
                <ArrowLeft size={13} />
                {language === "ur" ? "ترتیبات پر واپس" : tl("Back to Settings")}
              </Link>

              <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
                {/* Icon */}
                <div className="settings-hero-icon" style={{
                  width: "48px", height: "48px", borderRadius: "var(--radius-md)",
                  background: accentBg, color: accentColor,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                }}>
                  {icon}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.25rem" }}>
                    <h1 style={{
                      color: "var(--color-text)", fontWeight: 800, fontSize: "1.375rem",
                      letterSpacing: "-0.025em", lineHeight: 1.2, margin: 0,
                    }}>
                      {translateLabel(title, language)}
                    </h1>
                    <span style={{
                      fontSize: "0.6rem", fontWeight: 700, letterSpacing: "0.1em",
                      textTransform: "uppercase", color: "var(--color-text)",
                      background: accentBg, padding: "2px 8px",
                      borderRadius: "var(--radius-full)", whiteSpace: "nowrap",
                    }}>
                      {translateLabel(tag, language)}
                    </span>
                  </div>
                  <p style={{
                    color: "var(--color-text-secondary)", fontSize: "0.8125rem",
                    margin: 0, fontWeight: 400, maxWidth: "520px",
                  }}>
                    {translateLabel(description, language)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Actions */}
          {actions && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", flexShrink: 0 }}>
              {actions}
            </div>
          )}
        </div>
      </div>

      {/* ── Page Content ── */}
      {children}
    </div>
  );
}
