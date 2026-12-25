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
    name: "Teacher Portal",
    labelKey: "teacherPortal" as TranslationKey,
    href: "/teacher",
    icon: GraduationCap,
    badge: null,
  },
  {
    name: "Student Portal",
    labelKey: "studentPortal" as TranslationKey,
    href: "/student",
    icon: BookOpen,
    badge: null,
  },
  {
    name: "Roles & Access",
    labelKey: "rolesAccess" as TranslationKey,
    href: "/roles",
    icon: Settings,
    badge: null,
  },
  {
    name: "Admissions",
    labelKey: "admissions" as TranslationKey,
    href: "/admissions",
    icon: Users,
    badge: null,
  },
  {
    name: "Enquiries",
    labelKey: "enquiries" as TranslationKey,
    href: "/enquiries",
    icon: MessageSquare,
    badge: null,
  },
  {
    name: "Website CMS",
    labelKey: "websiteCms" as TranslationKey,
    href: "/website-cms",
    icon: Layers,
    badge: null,
  },
  {
    name: "Customization",
    labelKey: "customization" as TranslationKey,
    href: "/customization",
    icon: Sparkles,
    badge: null,
  },
  {
    name: "Timetable Generator",
    labelKey: "timetableGenerator" as TranslationKey,
    href: "/timetable-generator",
    icon: CalendarDays,
    badge: null,
  },
  {
    name: "Behaviour",
    labelKey: "behaviour" as TranslationKey,
    href: "/behaviour",
    icon: Award,
    badge: null,
  },
  {
    name: "Question Bank",
    labelKey: "questionBank" as TranslationKey,
    href: "/question-bank",
    icon: FolderOpen,
    badge: null,
  },
  {
    name: "Online Exams",
    labelKey: "onlineExams" as TranslationKey,
    href: "/online-exams",
    icon: ClipboardCheck,
    badge: null,
  },
  {
    name: "Accounts",
    labelKey: "accounts" as TranslationKey,
    href: "/accounts",
    icon: Wallet,
    badge: null,
  },
  {
    name: "Chat",
    labelKey: "chat" as TranslationKey,
    href: "/chat",
    icon: MessageSquare,
    badge: null,
  },
  {
    name: "Front Office",
    labelKey: "frontOffice" as TranslationKey,
    href: "/front-office",
    icon: Receipt,
    badge: null,
  },
  {
    name: "Store / POS",
    labelKey: "storePos" as TranslationKey,
    href: "/store",
    icon: Package,
    badge: null,
  },
  {
    name: "Hostel",
    labelKey: "hostel" as TranslationKey,
    href: "/hostel",
    icon: Layers,
    badge: null,
  },
  {
    name: "Report Builder",
    labelKey: "reportBuilder" as TranslationKey,
    href: "/report-builder",
    icon: BarChart3,
    badge: null,
  },
  {
    name: "Help Centre",
    labelKey: "helpCentre" as TranslationKey,
    href: "/help",
    icon: BookOpen,
    badge: null,
  },
  {
    name: "Notifications",
    labelKey: "notifications" as TranslationKey,
    href: "/notifications",
    icon: MessageSquare,
    badge: null,
  },
  {
    name: "Academic Setup",
    labelKey: "academicSetup" as TranslationKey,
    href: "/academic-setup",
    icon: CalendarDays,
    badge: null,
  },
  {
    name: "Reminders",
    labelKey: "reminders" as TranslationKey,
    href: "/reminders",
    icon: AlertCircle,
    badge: null,
  },
  {
    name: "Owner Reports",
    labelKey: "ownerReports" as TranslationKey,
    href: "/owner-reports",
    icon: BarChart3,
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

export interface SidebarProps {
  /** Mobile drawer open state (desktop rail is always visible). */
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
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

  const renderLink = (href: string, label: string, Icon: React.ElementType) => {
    const active = isLinkActive(href);
    return (
      <Link
        key={href}
        href={href}
        title={label}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={`sidebar-link${active ? " active" : ""}`}
        onClick={onClose}
      >
        <Icon size={21} aria-hidden="true" />
        <span className="sidebar-link-label">{label}</span>
      </Link>
    );
  };

  return (
    <>
      {isOpen && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Close navigation menu"
          onClick={onClose}
        />
      )}
      <aside className={`app-sidebar${isOpen ? " open" : ""}`} aria-label={t("mainNavigation")}>
        {/* Brand */}
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            {schoolLogo ? (
              <img src={schoolLogo} alt="School Logo" width={48} height={48} decoding="async" onError={() => setSchoolLogo(null)} />
            ) : (
              <GraduationCap size={24} aria-hidden="true" />
            )}
          </div>
          <div className="sidebar-school-name" title={schoolName || APP_METADATA.name}>
            {schoolName || APP_METADATA.name}
          </div>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          <div className="sidebar-nav-label">{t("mainNavigation")}</div>
          {visibleLinks.map((item) => renderLink(item.href, t(item.labelKey), item.icon))}
        </nav>

        {/* Settings pinned at the bottom */}
        {!isViewer && (
          <div className="sidebar-footer">
            {renderLink("/settings", t("settings"), Settings)}
          </div>
        )}
      </aside>
    </>
  );
};
