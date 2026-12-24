"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/lib/auth-context";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";
import {
  Palette,
  ShieldCheck,
  School,
  DatabaseBackup,
  Lock,
  ClipboardList,
  ArrowUpRight,
  Settings2,
  Layers,
  AlertTriangle,
  Info,
  MessageSquare,
  Radio,
  Archive,
  ShieldAlert,
  Receipt,
  Users,
} from "lucide-react";



const SETTINGS_SECTIONS = [
  {
    title: "Schools & Plan",
    description:
      "Your school, plan limits and usage. Platform super administrator can create schools and switch between them.",
    href: "/settings/schools",
    icon: School,
    accent: "#2563EB",
    accentBg: "#EFF6FF",
    actionText: "Manage Schools",
    tag: "Multi-School",
  },
  {
    title: "Parent Portal & Notices",
    description:
      "Create parent phone + PIN logins, link children, and publish school or class notices parents see at /parent.",
    href: "/settings/parent-portal",
    icon: Users,
    accent: "#2563EB",
    accentBg: "#EFF6FF",
    actionText: "Manage Parents",
    tag: "Parent Portal",
  },
  {
    title: "Software License & Activation",
    description:
      "View your installation authorization status, subscription term, cryptographic signature verification, or enter a new activation key.",
    href: "/settings/license",
    icon: ShieldCheck,
    accent: "#2563EB",       // blue
    accentBg: "#EFF6FF",
    actionText: "Manage License",
    tag: "Licensing",
  },
  {
    title: "School Profile & Branding",
    description:
      "Set your school name, address, contact details, official logo, and receipt header/footer. All printed documents draw from this profile.",
    href: "/settings/profile",
    icon: School,
    accent: "#2563EB",       // blue
    accentBg: "#EFF6FF",
    actionText: "Manage Profile",
    tag: "Profile",
  },

  {
    title: "WhatsApp Configuration",
    description:
      "Configure official school WhatsApp number, enable/disable WhatsApp communication, and customize default fee reminder message templates.",
    href: "/settings/whatsapp",
    icon: MessageSquare,
    accent: "#059669",       // emerald / green
    accentBg: "#ECFDF5",
    actionText: "Configure WhatsApp",
    tag: "Communication",
  },
  {
    title: "GSM / SMS Settings",
    description:
      "Configure GSM/LTE modem serial port, baud rate, master switch, and verify physical modem hardware connection status.",
    href: "/settings/gsm",
    icon: Radio,
    accent: "#0284C7",       // sky blue
    accentBg: "#F0F9FF",
    actionText: "Configure GSM",
    tag: "Hardware",
  },
  {
    title: "Archived Students",
    description:
      "View all students who have graduated or left school. Restore a student to Active status or use Graduate Class to archive an entire year group at once.",
    href: "/settings/archived",
    icon: Archive,
    accent: "#92400E",       // amber-brown
    accentBg: "#FEF3C7",
    actionText: "Manage Archives",
    tag: "Students",
  },
  {
    title: "Classes & Sections",
    description:
      "Define custom school grades, levels, and named sections (e.g. Grade 8 - Jasmine). Controls student enrollment and class-wise fee schedules.",
    href: "/settings/classes",
    icon: Layers,
    accent: "#4F46E5",       // indigo
    accentBg: "#EEF2FF",
    actionText: "Manage Classes",
    tag: "Academics",
  },
  {
    title: "Fee Configuration",
    description:
      "Configure standard fee heads, class-wise tuition schedules, recurring charges, and individual student scholarship concessions.",
    href: "/settings/fees",
    icon: Layers,
    accent: "#0284C7",       // sky
    accentBg: "#F0F9FF",
    actionText: "Configure Fees",
    tag: "Financial Setup",
  },
  {
    title: "Voucher & Receipt Customization",
    description:
      "Customize fee voucher and payment receipt titles, visual elements, paper dimensions, multi-up layout grids, typography, and policy notices.",
    href: "/settings/voucher-customization",
    icon: Receipt,
    accent: "#2563EB",       // blue
    accentBg: "#EFF6FF",
    actionText: "Customize Templates",
    tag: "Customization",
  },
  {
    title: "Staff Accounts & Users",
    description:
      "Create and manage staff logins. Assign Administrator, Cashier, or Viewer roles. Reset PINs and deactivate accounts.",
    href: "/settings/users",
    icon: ShieldCheck,
    accent: "#7C3AED",       // violet
    accentBg: "#F5F3FF",
    actionText: "Manage Staff",
    tag: "Access Control",
  },
  {
    title: "Security & Session",
    description:
      "Configure inactivity auto-logout timers, PIN lockout thresholds after failed attempts, and session security policies.",
    href: "/settings/security",
    icon: Lock,
    accent: "#DC2626",       // red
    accentBg: "#FEF2F2",
    actionText: "Configure Security",
    tag: "Security",
  },
  {
    title: "Database Backup & Safety",
    description:
      "Schedule automatic local backups with SHA-256 integrity checks. Optional Google Drive cloud sync. One-click restore with safety snapshot.",
    href: "/settings/backup",
    icon: DatabaseBackup,
    accent: "#059669",       // green
    accentBg: "#F0FDF4",
    actionText: "Manage Backups",
    tag: "Data Safety",
  },
  {
    title: "Appearance & Theme",
    description:
      "Customise brand colours, primary button styles, and accent tones. Changes apply system-wide instantly.",
    href: "/settings/appearance",
    icon: Palette,
    accent: "#D97706",       // amber
    accentBg: "#FFFBEB",
    actionText: "Configure Theme",
    tag: "Appearance",
  },
  {
    title: "Activity Log",
    description:
      "Keep a clear history of important actions performed inside the software — students, fees, payments, expenses, settings, and backups.",
    href: "/settings/audit",
    icon: ClipboardList,
    accent: "#0284C7",       // sky
    accentBg: "#F0F9FF",
    actionText: "View Activity Log",
    tag: "History",
  },

  {
    title: "Danger Zone & Factory Reset",

    description:
      "Purge all student rosters, fee vouchers, and payment records to return the local software to a clean first-time setup state.",
    href: "/settings/reset",
    icon: AlertTriangle,
    accent: "#E11D48",       // rose/red
    accentBg: "#FFF1F2",
    actionText: "Reset System",
    tag: "Destructive",
  },
  {
    title: "About & Software Information",
    description:
      "Architecture details, cryptographic signing specifications, technical attributions, and customer support channels.",
    href: "/settings/about",
    icon: Info,
    accent: "#475569",       // slate
    accentBg: "#F1F5F9",
    actionText: "View Details",
    tag: "System",
  },
];

const SETTINGS_TITLE_KEYS: Record<string, TranslationKey> = {
  "/settings/schools": "setSchoolsPlan",
  "/settings/parent-portal": "setParentPortal",
  "/settings/license": "setLicense",
  "/settings/profile": "setProfile",
  "/settings/whatsapp": "setWhatsapp",
  "/settings/gsm": "setGsm",
  "/settings/archived": "setArchived",
  "/settings/classes": "setClasses",
  "/settings/fees": "setFees",
  "/settings/voucher-customization": "setVoucher",
  "/settings/users": "setUsers",
  "/settings/security": "setSecurity",
  "/settings/backup": "setBackup",
  "/settings/appearance": "setAppearance",
  "/settings/audit": "setAudit",
  "/settings/reset": "setReset",
  "/settings/about": "setAbout"
};

export default function SettingsIndexPage() {
  const { isViewer, isAdmin, isLoading: isAuthLoading } = useAuth();
  const { t, language } = useLanguage();

  if (!isAuthLoading && isViewer) {
    return (
      <AppShell>
        <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
          <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
            <ShieldAlert size={28} />
          </div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {t("accessRestricted")}
          </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
            {t("viewerNoSettings")}
          </p>
        </div>
      </AppShell>
    );
  }

  // Filter settings: Admin gets everything. Administration gets operational settings only.
  const visibleSettings = SETTINGS_SECTIONS.filter((section) => {
    if (isAdmin) return true;
    // Hide high-risk system/security sections from non-Admin
    const adminOnlyPaths = [
      "/settings/license",
      "/settings/users",
      "/settings/security",
      "/settings/backup",
      "/settings/audit",
      "/settings/reset",
      "/settings/parent-portal",
    ];
    return !adminOnlyPaths.includes(section.href);
  });

  return (
    <AppShell>

      <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>

        {/* ── Page Header ── */}
        <div
          style={{
            background: "linear-gradient(135deg, var(--color-primary) 0%, #1e40af 100%)",
            borderRadius: "var(--radius-lg)",
            padding: "2rem 2.25rem",
            position: "relative",
            overflow: "hidden",
            boxShadow: "0 4px 24px rgba(37,99,235,0.18)",
          }}
        >
          {/* decorative ring */}
          <div style={{
            position: "absolute", top: "-40px", right: "-40px",
            width: "180px", height: "180px", borderRadius: "50%",
            border: "40px solid rgba(255,255,255,0.07)",
            pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", bottom: "-60px", right: "80px",
            width: "120px", height: "120px", borderRadius: "50%",
            border: "28px solid rgba(255,255,255,0.05)",
            pointerEvents: "none",
          }} />

          <div style={{ display: "flex", alignItems: "center", gap: "1rem", position: "relative" }}>
            <div style={{
              width: "48px", height: "48px", borderRadius: "var(--radius-md)",
              background: "rgba(255,255,255,0.15)",
              display: "flex", alignItems: "center", justifyContent: "center",
              backdropFilter: "blur(6px)",
            }}>
              <Settings2 size={24} color="#fff" />
            </div>
            <div>
              <h1 style={{
                color: "#fff", fontWeight: 800,
                fontSize: "1.5rem", letterSpacing: "-0.03em",
                lineHeight: 1.2, margin: 0,
              }}>
                {t("systemSettings")}
              </h1>
              <p style={{
                color: "rgba(255,255,255,0.72)", fontSize: "0.8125rem",
                marginTop: "0.25rem", fontWeight: 400,
              }}>
                {t("settingsOverview")}
              </p>
            </div>
          </div>
        </div>

        {/* ── Section Label ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{
            fontSize: "0.6875rem", fontWeight: 700, letterSpacing: "0.1em",
            textTransform: "uppercase", color: "var(--color-text-muted)",
          }}>
            {t("configurationAreas")}
          </span>
          <div style={{ flex: 1, height: "1px", background: "var(--color-border)" }} />
          <span style={{
            fontSize: "0.6875rem", fontWeight: 600, color: "var(--color-text-muted)",
          }}>
            {visibleSettings.length} {t("sectionsWord")}
          </span>
        </div>

        {/* ── Cards Grid ── */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: "1.25rem",
        }}>
          {visibleSettings.map((sec) => {
            const Icon = sec.icon;

            return (
              <Link
                key={sec.title}
                href={sec.href}
                style={{ textDecoration: "none" }}
              >
                <div
                  className="settings-card"
                  style={{
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-lg)",
                    padding: "1.5rem",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    gap: "1rem",
                    boxShadow: "var(--shadow-sm)",
                    transition: "transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease",
                    cursor: "pointer",
                    position: "relative",
                    overflow: "hidden",
                  }}
                  onMouseEnter={(e) => {
                    const el = e.currentTarget;
                    el.style.transform = "translateY(-3px)";
                    el.style.boxShadow = "0 8px 28px rgba(15,23,42,0.1)";
                    el.style.borderColor = sec.accent + "55";
                  }}
                  onMouseLeave={(e) => {
                    const el = e.currentTarget;
                    el.style.transform = "translateY(0)";
                    el.style.boxShadow = "var(--shadow-sm)";
                    el.style.borderColor = "var(--color-border)";
                  }}
                >
                  {/* top-right accent stripe */}
                  <div style={{
                    position: "absolute", top: 0, right: 0,
                    width: "4px", height: "100%",
                    background: sec.accent,
                    borderRadius: "0 var(--radius-lg) var(--radius-lg) 0",
                    opacity: 0.5,
                  }} />

                  {/* Icon + Tag row */}
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
                    <div style={{
                      width: "44px", height: "44px",
                      borderRadius: "var(--radius-md)",
                      background: sec.accentBg,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0,
                    }}>
                      <Icon size={22} color={sec.accent} strokeWidth={1.75} />
                    </div>
                    <span style={{
                      fontSize: "0.6rem", fontWeight: 700, letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: sec.accent,
                      background: sec.accentBg,
                      padding: "3px 8px",
                      borderRadius: "var(--radius-full)",
                      border: `1px solid ${sec.accent}28`,
                      whiteSpace: "nowrap",
                    }}>
                      {sec.tag}
                    </span>
                  </div>

                  {/* Text block */}
                  <div style={{ flex: 1 }}>
                    <h3 style={{
                      fontSize: "0.9375rem", fontWeight: 700,
                      color: "var(--color-text)", margin: "0 0 0.375rem",
                      letterSpacing: "-0.01em",
                    }}>
                      {SETTINGS_TITLE_KEYS[sec.href] ? t(SETTINGS_TITLE_KEYS[sec.href]) : sec.title}
                    </h3>
                    <p style={{
                      fontSize: "0.78125rem",
                      color: "var(--color-text-secondary)",
                      lineHeight: 1.6,
                      margin: 0,
                    }}>
                      {sec.description}
                    </p>
                  </div>

                  {/* Action footer */}
                  <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    paddingTop: "0.875rem",
                    borderTop: "1px solid var(--color-border)",
                    marginTop: "auto",
                  }}>
                    <span style={{
                      fontSize: "0.8rem", fontWeight: 700,
                      color: sec.accent,
                      letterSpacing: "-0.01em",
                    }}>
                      {language === "ur" ? t("openSection") : sec.actionText}
                    </span>
                    <div style={{
                      width: "28px", height: "28px", borderRadius: "var(--radius-sm)",
                      background: sec.accentBg,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0,
                    }}>
                      <ArrowUpRight size={14} color={sec.accent} strokeWidth={2.5} />
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* ── Bottom Info Bar ── */}
        <div style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "0.875rem 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div style={{
              width: "8px", height: "8px", borderRadius: "50%",
              background: "var(--color-success)",
              boxShadow: "0 0 0 3px var(--color-success-light)",
            }} />
            <span style={{ fontSize: "0.78125rem", color: "var(--color-text-secondary)", fontWeight: 500 }}>
              All system modules are active and operational
            </span>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
            School Fee Management System · Local-First · Offline Ready
          </span>
        </div>

      </div>
    </AppShell>
  );
}
