"use client";
import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, CreditCard, ClipboardCheck, GraduationCap, Award, BarChart3, Settings, ChevronDown } from "lucide-react";
import { APP_METADATA } from "@/lib/constants";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";
import { useAuth } from "@/lib/auth-context";
import { getSchoolProfile } from "@/lib/api";
import { getModules } from "@/lib/phase7b-api";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";

type Item = { labelKey: TranslationKey; href: string; module?: string };
type Group = { id: string; labelKey: TranslationKey; icon: React.ElementType; items: Item[] };
// Minimal menu: only eight main sections. Every other page lives
// inside one of them. Optional modules stay hidden until turned on
// in Settings > Customization > Modules.
const GROUPS: Group[] = [
  { id: "dashboard", labelKey: "dashboard", icon: LayoutDashboard, items: [
    { labelKey: "dashboard", href: "/dashboard" },
    { labelKey: "notifications", href: "/notifications" } ] },
  { id: "students", labelKey: "students", icon: Users, items: [
    { labelKey: "students", href: "/students" },
    { labelKey: "siblings", href: "/siblings" },
    { labelKey: "admissions", href: "/admissions", module: "admissions" },
    { labelKey: "enquiries", href: "/enquiries", module: "enquiries" },
    { labelKey: "certificates", href: "/certificates", module: "certificates" },
    { labelKey: "idCards", href: "/id-cards", module: "id_cards" },
    { labelKey: "behaviour", href: "/behaviour", module: "behaviour" },
    { labelKey: "library", href: "/library", module: "library" },
    { labelKey: "hostel", href: "/hostel", module: "hostel" },
    { labelKey: "transport", href: "/transport", module: "transport" } ] },
  { id: "fees", labelKey: "fees", icon: CreditCard, items: [
    { labelKey: "feeGeneration", href: "/fee-generation" },
    { labelKey: "feeSubmission", href: "/fee-submission" },
    { labelKey: "paymentHistory", href: "/payments" },
    { labelKey: "outstandingDues", href: "/dues" },
    { labelKey: "expenses", href: "/expenses" },
    { labelKey: "accounts", href: "/accounts" },
    { labelKey: "reminders", href: "/reminders" },
    { labelKey: "whatsapp", href: "/whatsapp", module: "whatsapp" },
    { labelKey: "smsReminders", href: "/sms", module: "sms" },
    { labelKey: "inventory", href: "/inventory", module: "inventory" },
    { labelKey: "storePos", href: "/store", module: "store" } ] },
  { id: "attendance", labelKey: "attendance", icon: ClipboardCheck, items: [
    { labelKey: "attendance", href: "/attendance", module: "attendance" },
    { labelKey: "qrAttendance", href: "/qr-attendance", module: "attendance" },
    { labelKey: "staffAttendance", href: "/staff-attendance", module: "attendance" },
    { labelKey: "leaveApplications", href: "/leave" } ] },
  { id: "teachers", labelKey: "teachers", icon: GraduationCap, items: [
    { labelKey: "rolesAccess", href: "/roles" },
    { labelKey: "teacherPortal", href: "/teacher" },
    { labelKey: "studentPortal", href: "/student" },
    { labelKey: "parentPortal", href: "/parent" },
    { labelKey: "homework", href: "/homework", module: "homework" },
    { labelKey: "timetable", href: "/timetable", module: "timetable" },
    { labelKey: "payroll", href: "/payroll", module: "payroll" },
    { labelKey: "studyMaterial", href: "/study-material" },
    { labelKey: "chat", href: "/chat" },
    { labelKey: "frontOffice", href: "/front-office" },
    { labelKey: "academicSetup", href: "/academic-setup" } ] },
  { id: "exams", labelKey: "exams", icon: Award, items: [
    { labelKey: "exams", href: "/exams", module: "exams" },
    { labelKey: "examReports", href: "/exam-reports", module: "exams" },
    { labelKey: "questionBank", href: "/question-bank", module: "exams" },
    { labelKey: "onlineExams", href: "/online-exams", module: "online_exams" } ] },
  { id: "reports", labelKey: "reports", icon: BarChart3, items: [
    { labelKey: "reports", href: "/reports" },
    { labelKey: "reportBuilder", href: "/report-builder" },
    { labelKey: "ownerReports", href: "/owner-reports" } ] },
  { id: "settings", labelKey: "settings", icon: Settings, items: [
    { labelKey: "settings", href: "/settings" },
    { labelKey: "customization", href: "/customization" },
    { labelKey: "websiteCms", href: "/website-cms", module: "website" },
    { labelKey: "helpCentre", href: "/help" } ] },
];

export interface SidebarProps { isOpen?: boolean; onClose?: () => void; }

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
  const pathname = usePathname();
  const { isViewer, isAuthenticated } = useAuth();
  const { t, tl } = useLanguage();
  const [schoolName, setSchoolName] = useState("");
  const [schoolLogo, setSchoolLogo] = useState<string | null>(null);
  const [modules, setModules] = useState<Record<string, boolean> | null>(null);
  const [open, setOpen] = useState<string>("");
  const isActive = useCallback((href: string) =>
    pathname === href || pathname.startsWith(href + "/"), [pathname]);

  useEffect(() => {
    if (!isAuthenticated) return;
    getModules().then((r) => setModules(r.modules || {}))
      .catch(() => setModules({}));
    getSchoolProfile().then((p) => {
      setSchoolName(p?.school_name || ""); setSchoolLogo(p?.logo_data || null);
    }).catch(() => {});
  }, [isAuthenticated]);

  useEffect(() => {
    const g = GROUPS.find((gr) => gr.items.some((i) => isActive(i.href)));
    if (g) setOpen(g.id);
  }, [pathname, isActive]);

  useEffect(() => {
    const h = (e?: any) => {
      if (e?.detail?.school_name !== undefined) setSchoolName(e.detail.school_name || "");
      if (e?.detail?.logo_data !== undefined) setSchoolLogo(e.detail.logo_data || null);
    };
    window.addEventListener("school-profile-updated", h);
    return () => window.removeEventListener("school-profile-updated", h);
  }, []);

  const visible = (i: Item) => {
    if (isViewer && ["/fee-submission", "/whatsapp", "/sms"].includes(i.href)) return false;
    // Hidden-by-default modules wait for the module list, so they
    // never flash in the menu before it loads.
    if (i.module && modules === null) return false;
    if (i.module && modules?.[i.module] === false) return false;
    return true;
  };

  return (
    <>
      {isOpen && <button type="button" className="sidebar-scrim" aria-label={tl("Close navigation menu")} onClick={onClose} />}
      <aside className={`app-sidebar${isOpen ? " open" : ""}`} aria-label={t("mainNavigation")}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <img src={schoolLogo || LOGO_Q_DATA_URI} alt={tl("School Logo")} width={44} height={44} decoding="async"
              style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover", background: "#FFFFFF" }}
              onError={() => setSchoolLogo(null)} />
          </div>
          <div className="sidebar-school-name" title={schoolName || APP_METADATA.name}>
            {schoolName || APP_METADATA.name}
          </div>
        </div>
        <nav className="sidebar-nav">
          {GROUPS.map((g) => {
            const items = g.items.filter(visible);
            if (!items.length) return null;
            const expanded = open === g.id;
            const activeGroup = items.some((i) => isActive(i.href));
            return (
              <section key={g.id} className="sidebar-group">
                <button type="button" className={`sidebar-link${activeGroup ? " active" : ""}`}
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? "" : g.id)}
                  style={{ width: "100%", minHeight: 52 }}>
                  <g.icon size={22} aria-hidden="true" />
                  <span className="sidebar-link-label" style={{ flex: 1, textAlign: "start" }}>{t(g.labelKey)}</span>
                  <ChevronDown size={18} aria-hidden="true"
                    style={{ transform: expanded ? "rotate(180deg)" : undefined }} />
                </button>
                {expanded && (
                  <div className="sidebar-group-body">
                    {items.map((item) => (
                      <div key={item.href} className="sidebar-row">
                        <Link href={item.href} aria-current={isActive(item.href) ? "page" : undefined}
                          className={`sidebar-link${isActive(item.href) ? " active" : ""}`}
                          onClick={onClose} style={{ paddingInlineStart: "2.6rem" }}>
                          <span className="sidebar-link-label">{t(item.labelKey)}</span>
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </nav>
      </aside>
    </>
  );
};
