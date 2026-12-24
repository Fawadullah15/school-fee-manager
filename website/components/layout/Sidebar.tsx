"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Layers,
  CreditCard,
  History,
  AlertCircle,
  BarChart3,
  MessageSquare,
  Settings,
  GraduationCap,
  Sparkles,
  Users2,
  Receipt,
  Bus,
  Wallet,
  CalendarDays,
  Zap,
  ClipboardCheck,
  Award,
  BookOpen,
  CalendarOff,
  ScrollText,
  ContactRound,
  LibraryBig,
  Package,
  QrCode,
  FileBarChart,
  UserCheck,
  FolderOpen,
} from "lucide-react";
import { APP_METADATA } from "@/lib/constants";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useAuth } from "@/lib/auth-context";
import { getSchoolProfile } from "@/lib/api";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";

const SIDEBAR_LINKS = [
  {
    name: "Quick Actions",
    labelKey: "quickActions" as TranslationKey,
    href: "/quick-actions",
    icon: Zap,
    badge: null,
  },
  {
    name: "Dashboard",
    labelKey: "dashboard" as TranslationKey,
    href: "/",
    icon: LayoutDashboard,
    badge: null,
  },
  {
    name: "Students",
    labelKey: "students" as TranslationKey,
    href: "/students",
    icon: Users,
    badge: null,
  },


  {
    name: "Siblings",
    labelKey: "siblings" as TranslationKey,
    href: "/siblings",
    icon: Users2,
    badge: null,
  },
  {
    name: "Fee Generation",
    labelKey: "feeGeneration" as TranslationKey,
    href: "/fee-generation",
    icon: Sparkles,
    badge: null,
  },
  {
    name: "Fee Submission",
    labelKey: "feeSubmission" as TranslationKey,
    href: "/fee-submission",
    icon: CreditCard,
    badge: null,
  },
  {
    name: "Fee Submission History",
    labelKey: "paymentHistory" as TranslationKey,
    href: "/payments",
    icon: History,
    badge: null,
  },
  {
    name: "Outstanding Dues",
    labelKey: "outstandingDues" as TranslationKey,
    href: "/dues",
    icon: AlertCircle,
    badge: null,
  },
  {
    name: "Reports",
    labelKey: "reports" as TranslationKey,
    href: "/reports",
    icon: BarChart3,
    badge: null,
  },
  {
    name: "WhatsApp",
    labelKey: "whatsapp" as TranslationKey,
    href: "/whatsapp",
    icon: MessageSquare,
    badge: null,
  },
  {
    name: "SMS Reminders",
    labelKey: "smsReminders" as TranslationKey,
    href: "/sms",
    icon: MessageSquare,
    badge: null,
  },
  {
    name: "Attendance",
    labelKey: "attendance" as TranslationKey,
    href: "/attendance",
    icon: ClipboardCheck,
    badge: null,
  },
  {
    name: "Exams & Results",
    labelKey: "exams" as TranslationKey,
    href: "/exams",
    icon: Award,
    badge: null,
  },
  {
    name: "Homework Diary",
    labelKey: "homework" as TranslationKey,
    href: "/homework",
    icon: BookOpen,
    badge: null,
  },
  {
    name: "Leave Applications",
    labelKey: "leaveApplications" as TranslationKey,
    href: "/leave",
    icon: CalendarOff,
    badge: null,
  },
  {
    name: "Transport",
    labelKey: "transport" as TranslationKey,
    href: "/transport",
    icon: Bus,
    badge: null,
  },
  {
    name: "Staff Payroll",
    labelKey: "payroll" as TranslationKey,
    href: "/payroll",
    icon: Wallet,
    badge: null,
  },
  {
    name: "Timetable",
    labelKey: "timetable" as TranslationKey,
    href: "/timetable",
    icon: CalendarDays,
    badge: null,
  },
  {
    name: "Certificates",
    labelKey: "certificates" as TranslationKey,
    href: "/certificates",
    icon: ScrollText,
    badge: null,
  },
  {
    name: "ID & Admit Cards",
    labelKey: "idCards" as TranslationKey,
    href: "/id-cards",
    icon: ContactRound,
    badge: null,
  },
  {
    name: "Study Material",
    labelKey: "studyMaterial" as TranslationKey,
    href: "/study-material",
    icon: FolderOpen,
    badge: null,
  },
  {
    name: "Staff Attendance",
    labelKey: "staffAttendance" as TranslationKey,
    href: "/staff-attendance",
    icon: UserCheck,
    badge: null,
  },
  {
    name: "QR Attendance",
    labelKey: "qrAttendance" as TranslationKey,
    href: "/qr-attendance",
    icon: QrCode,
    badge: null,
  },
  {
    name: "Exam Reports",
    labelKey: "examReports" as TranslationKey,
    href: "/exam-reports",
    icon: FileBarChart,
    badge: null,
  },
  {
    name: "Library",
    labelKey: "library" as TranslationKey,
    href: "/library",
    icon: LibraryBig,
    badge: null,
  },
  {
    name: "Inventory",
    labelKey: "inventory" as TranslationKey,
    href: "/inventory",
    icon: Package,
    badge: null,
  },
  {
    name: "Expenses",
    labelKey: "expenses" as TranslationKey,
    href: "/expenses",
    icon: Receipt,
    badge: null,
  },
];

export const Sidebar: React.FC = () => {
  const pathname = usePathname();
  const { theme } = useTheme();
  const { isViewer, isAdministration, isAdmin } = useAuth();
  const { t } = useLanguage();
  const [schoolName, setSchoolName] = useState<string>("");
  const [schoolLogo, setSchoolLogo] = useState<string | null>(null);

  // Dynamic role-based navigation filtering
  const visibleLinks = SIDEBAR_LINKS.filter((item) => {
    if (isViewer) {
      // Viewer is read-only: hide payment collection and active communication dispatch
      if (item.href === "/fee-submission") return false;
      if (item.href === "/whatsapp") return false;
      if (item.href === "/sms") return false;
    }
    return true;
  });


  const fetchProfile = useCallback(() => {
    getSchoolProfile()
      .then((profile) => {
        if (profile?.school_name) setSchoolName(profile.school_name);
        else setSchoolName("");
        if (profile?.logo_data) setSchoolLogo(profile.logo_data);
        else setSchoolLogo(null);
      })
      .catch((err) => {
        console.warn("Could not load dynamic school profile for sidebar:", err);
      });
  }, []);

  useEffect(() => {
    fetchProfile();

    const handleProfileUpdate = (e?: any) => {
      if (e?.detail) {
        if (e.detail.school_name !== undefined) setSchoolName(e.detail.school_name || "");
        if (e.detail.logo_data !== undefined) setSchoolLogo(e.detail.logo_data || null);
      } else {
        fetchProfile();
      }
    };

    window.addEventListener("school-profile-updated", handleProfileUpdate);
    return () => {
      window.removeEventListener("school-profile-updated", handleProfileUpdate);
    };
  }, [fetchProfile]);

  const isLinkActive = (href: string) => {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname.startsWith(href) || (href === "/settings/appearance" && pathname.startsWith("/settings"));
  };

  return (
    <aside
      style={{
        width: "var(--sidebar-width)",
        backgroundColor: "var(--color-sidebar)",
        color: "var(--color-sidebar-text)",
        position: "fixed",
        top: 0,
        bottom: 0,
        left: 0,
        display: "flex",
        flexDirection: "column",
        zIndex: 40,
        borderRight: "1px solid #1E293B",
      }}
    >
      {/* Brand Header */}
      <div
        style={{
          padding: "1.125rem 1.25rem",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          borderBottom: "1px solid #1E293B",
        }}
      >
        <div
          style={{
            width: "40px",
            height: "40px",
            borderRadius: "8px",
            backgroundColor: schoolLogo ? "#FFFFFF" : "var(--color-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#FFFFFF",
            flexShrink: 0,
            overflow: "hidden",
            border: schoolLogo ? "1px solid rgba(255, 255, 255, 0.2)" : "none",
            boxShadow: schoolLogo ? "0 1px 3px rgba(0,0,0,0.2)" : "none",
          }}
        >
          {schoolLogo ? (
            <img
              src={schoolLogo}
              alt="School Logo"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                padding: "2px",
              }}
              onError={() => setSchoolLogo(null)}
            />
          ) : (
            <GraduationCap size={22} />
          )}
        </div>
        <div style={{ overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 0 }}>
          <div
            style={{
              fontWeight: 700,
              fontSize: "0.925rem",
              color: "#F8FAFC",
              letterSpacing: "-0.01em",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
              overflow: "hidden",
              lineHeight: 1.25,
            }}
            title={schoolName || APP_METADATA.name}
          >
            {schoolName || APP_METADATA.name}
          </div>
          {schoolName ? (
            <div
              style={{
                fontSize: "0.7rem",
                color: "var(--color-sidebar-muted)",
                whiteSpace: "nowrap",
                textOverflow: "ellipsis",
                overflow: "hidden",
                marginTop: "1px",
                fontWeight: 500,
              }}
            >
              {APP_METADATA.name}
            </div>
          ) : null}
        </div>
      </div>

      {/* Navigation List */}
      <nav
        style={{
          flex: 1,
          padding: "1rem 0.75rem",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "0.25rem",
        }}
      >
        <div
          style={{
            fontSize: "0.6875rem",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "var(--color-sidebar-muted)",
            padding: "0.25rem 0.75rem 0.5rem 0.75rem",
          }}
        >
          {t("mainNavigation")}
        </div>

        {visibleLinks.map((item) => {
          const active = isLinkActive(item.href);
          const Icon = item.icon;


          return (
            <Link
              key={item.name}
              href={item.href}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.55rem 0.75rem",
                borderRadius: "var(--radius-sm)",
                color: active ? "#FFFFFF" : "var(--color-sidebar-muted)",
                backgroundColor: active ? "var(--color-primary)" : "transparent",
                fontWeight: active ? 600 : 400,
                fontSize: "0.85rem",
                transition: "all 0.15s ease",
              }}
              onMouseEnter={(e) => {
                if (!active) {
                  e.currentTarget.style.backgroundColor = "var(--color-sidebar-hover)";
                  e.currentTarget.style.color = "#F8FAFC";
                }
              }}
              onMouseLeave={(e) => {
                if (!active) {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = "var(--color-sidebar-muted)";
                }
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                <span
                  style={{
                    display: "inline-flex",
                    color: active ? "#FFFFFF" : "var(--color-sidebar-muted)",
                  }}
                >
                  <Icon size={18} />
                </span>
                <span>{t(item.labelKey)}</span>
              </div>
              {item.badge && (
                <span
                  style={{
                    fontSize: "0.65rem",
                    padding: "0.15rem 0.45rem",
                    borderRadius: "4px",
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    color: "#94A3B8",
                    fontWeight: 500,
                  }}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Settings at the very bottom of the sidebar */}
      {!isViewer && (
        <div
          style={{
            padding: "0.75rem",
            borderTop: "1px solid #1E293B",
          }}
        >
          {(() => {
            const active = isLinkActive("/settings");
            return (
              <Link
                href="/settings"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  color: active ? "#FFFFFF" : "var(--color-sidebar-muted)",
                  backgroundColor: active ? "var(--color-primary)" : "transparent",
                  fontWeight: active ? 600 : 400,
                  fontSize: "0.85rem",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  if (!active) {
                    e.currentTarget.style.backgroundColor = "var(--color-sidebar-hover)";
                    e.currentTarget.style.color = "#F8FAFC";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!active) {
                    e.currentTarget.style.backgroundColor = "transparent";
                    e.currentTarget.style.color = "var(--color-sidebar-muted)";
                  }
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      color: active ? "#FFFFFF" : "var(--color-sidebar-muted)",
                    }}
                  >
                    <Settings size={18} />
                  </span>
                  <span>{t("settings")}</span>
                </div>
              </Link>
            );
          })()}
        </div>
      )}
    </aside>
  );
};
