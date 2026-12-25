import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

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

  if (!isAuthLoading && isViewer) {
    return (
      <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
        <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
          <ShieldAlert size={28} />
        </div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          Access Restricted
        </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
          Your account has a <strong>Viewer</strong> role and does not have permission to view or configure settings.
        </p>
      </div>
    );
  }

  if (!isAuthLoading && adminOnly && !isAdmin) {
    return (
      <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
        <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
          <ShieldAlert size={28} />
        </div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          Administrator Privileges Required
        </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
          This configuration area contains sensitive administrative controls and requires an <strong>Admin</strong> account.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      {/* ── Page Header Banner ── */}
      <div
        style={{
          background: "linear-gradient(135deg, var(--color-sidebar) 0%, color-mix(in srgb, var(--color-primary) 72%, var(--color-sidebar)) 100%)",
          borderRadius: "var(--radius-lg)",
          padding: "1.75rem 2rem",
          position: "relative",
          overflow: "hidden",
          boxShadow: "var(--shadow-md)",
        }}
      >
        {/* Decorative rings */}
        <div style={{
          position: "absolute", top: "-50px", right: "-50px",
          width: "200px", height: "200px", borderRadius: "50%",
          border: "44px solid rgba(255,255,255,0.07)", pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", bottom: "-70px", right: "100px",
          width: "130px", height: "130px", borderRadius: "50%",
          border: "30px solid rgba(255,255,255,0.05)", pointerEvents: "none",
        }} />

        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            {/* Back link */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <Link
                href="/settings"
                style={{
                  display: "inline-flex", alignItems: "center", gap: "0.375rem",
                  fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.7)",
                  textDecoration: "none", letterSpacing: "0.01em",
                  transition: "color 0.15s",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
                onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")}
              >
                <ArrowLeft size={13} />
                Back to Settings
              </Link>

              <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
                {/* Icon */}
                <div style={{
                  width: "48px", height: "48px", borderRadius: "var(--radius-md)",
                  background: "rgba(255,255,255,0.18)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  backdropFilter: "blur(6px)", flexShrink: 0,
                }}>
                  {icon}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", marginBottom: "0.25rem" }}>
                    <h1 style={{
                      color: "#fff", fontWeight: 800, fontSize: "1.375rem",
                      letterSpacing: "-0.025em", lineHeight: 1.2, margin: 0,
                    }}>
                      {title}
                    </h1>
                    <span style={{
                      fontSize: "0.6rem", fontWeight: 700, letterSpacing: "0.1em",
                      textTransform: "uppercase", color: "var(--color-primary)",
                      background: "#fff", padding: "2px 8px",
                      borderRadius: "var(--radius-full)", whiteSpace: "nowrap",
                    }}>
                      {tag}
                    </span>
                  </div>
                  <p style={{
                    color: "rgba(255,255,255,0.75)", fontSize: "0.8125rem",
                    margin: 0, fontWeight: 400, maxWidth: "520px",
                  }}>
                    {description}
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
