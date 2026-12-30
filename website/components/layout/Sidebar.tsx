"use client";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, Layers, CreditCard, History, AlertCircle, BarChart3, MessageSquare, Settings, GraduationCap, Sparkles, Users2, Receipt, Bus, Wallet, CalendarDays, Zap, ClipboardCheck, Award, BookOpen, CalendarOff, ScrollText, ContactRound, LibraryBig, Package, QrCode, FileBarChart, UserCheck, FolderOpen, Search, Star, ChevronDown, Clock3, Rows3, Rows2, X } from "lucide-react";
import { APP_METADATA } from "@/lib/constants";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";
import { useAuth } from "@/lib/auth-context";
import { fetchFromApi, getSchoolProfile } from "@/lib/api";
import { getModules } from "@/lib/phase7b-api";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";

type Item = { name: string; labelKey: TranslationKey; href: string; icon: React.ElementType; module?: string; keywords?: string };
type Group = { id: string; en: string; ur: string; items: Item[] };
const GROUPS: Group[] = [
  { id: "main", en: "Main", ur: "مرکزی", items: [
    { name: "Quick Actions", labelKey: "quickActions", href: "/quick-actions", icon: Zap },
    { name: "Dashboard", labelKey: "dashboard", href: "/dashboard", icon: LayoutDashboard },
    { name: "Notifications", labelKey: "notifications", href: "/notifications", icon: MessageSquare } ] },
  { id: "fees", en: "Fees & Money", ur: "فیس اور رقم", items: [
    { name: "Fee Generation", labelKey: "feeGeneration", href: "/fee-generation", icon: Sparkles },
    { name: "Fee Submission", labelKey: "feeSubmission", href: "/fee-submission", icon: CreditCard },
    { name: "Fee Submission History", labelKey: "paymentHistory", href: "/payments", icon: History },
    { name: "Outstanding Dues", labelKey: "outstandingDues", href: "/dues", icon: AlertCircle },
    { name: "Expenses", labelKey: "expenses", href: "/expenses", icon: Receipt },
    { name: "Accounts", labelKey: "accounts", href: "/accounts", icon: Wallet },
    { name: "Reminders", labelKey: "reminders", href: "/reminders", icon: AlertCircle } ] },
  { id: "people", en: "People", ur: "افراد", items: [
    { name: "Students", labelKey: "students", href: "/students", icon: Users },
    { name: "Siblings", labelKey: "siblings", href: "/siblings", icon: Users2 },
    { name: "Admissions", labelKey: "admissions", href: "/admissions", icon: Users, module: "admissions" },
    { name: "Enquiries", labelKey: "enquiries", href: "/enquiries", icon: MessageSquare, module: "enquiries" },
    { name: "Teacher Portal", labelKey: "teacherPortal", href: "/teacher", icon: GraduationCap },
    { name: "Student Portal", labelKey: "studentPortal", href: "/student", icon: BookOpen },
    { name: "Roles & Access", labelKey: "rolesAccess", href: "/roles", icon: Settings, keywords: "credentials pin portal login issue generate student teacher parent password access" } ] },
  { id: "academics", en: "Academics", ur: "تعلیمی", items: [
    { name: "Attendance", labelKey: "attendance", href: "/attendance", icon: ClipboardCheck, module: "attendance" },
    { name: "QR Attendance", labelKey: "qrAttendance", href: "/qr-attendance", icon: QrCode, module: "attendance" },
    { name: "Staff Attendance", labelKey: "staffAttendance", href: "/staff-attendance", icon: UserCheck, module: "attendance" },
    { name: "Exams & Results", labelKey: "exams", href: "/exams", icon: Award, module: "exams" },
    { name: "Exam Reports", labelKey: "examReports", href: "/exam-reports", icon: FileBarChart, module: "exams" },
    { name: "Online Exams", labelKey: "onlineExams", href: "/online-exams", icon: ClipboardCheck, module: "exams" },
    { name: "Question Bank", labelKey: "questionBank", href: "/question-bank", icon: FolderOpen, module: "exams" },
    { name: "Homework Diary", labelKey: "homework", href: "/homework", icon: BookOpen, module: "homework" },
    { name: "Leave Applications", labelKey: "leaveApplications", href: "/leave", icon: CalendarOff },
    { name: "Timetable", labelKey: "timetable", href: "/timetable", icon: CalendarDays, module: "timetable" },
    { name: "Timetable Generator", labelKey: "timetableGenerator", href: "/timetable-generator", icon: CalendarDays, module: "timetable" },
    { name: "Behaviour", labelKey: "behaviour", href: "/behaviour", icon: Award },
    { name: "Academic Setup", labelKey: "academicSetup", href: "/academic-setup", icon: CalendarDays },
    { name: "Study Material", labelKey: "studyMaterial", href: "/study-material", icon: FolderOpen },
    { name: "Certificates", labelKey: "certificates", href: "/certificates", icon: ScrollText, module: "certificates" },
    { name: "ID & Admit Cards", labelKey: "idCards", href: "/id-cards", icon: ContactRound, module: "id_cards" } ] },
  { id: "operations", en: "Operations", ur: "انتظام", items: [
    { name: "Transport", labelKey: "transport", href: "/transport", icon: Bus, module: "transport" },
    { name: "Staff Payroll", labelKey: "payroll", href: "/payroll", icon: Wallet, module: "payroll" },
    { name: "Library", labelKey: "library", href: "/library", icon: LibraryBig, module: "library" },
    { name: "Inventory", labelKey: "inventory", href: "/inventory", icon: Package, module: "inventory" },
    { name: "Store / POS", labelKey: "storePos", href: "/store", icon: Package, module: "inventory" },
    { name: "Hostel", labelKey: "hostel", href: "/hostel", icon: Layers },
    { name: "Front Office", labelKey: "frontOffice", href: "/front-office", icon: Receipt } ] },
  { id: "communication", en: "Communication", ur: "رابطہ", items: [
    { name: "WhatsApp", labelKey: "whatsapp", href: "/whatsapp", icon: MessageSquare, module: "whatsapp" },
    { name: "SMS Reminders", labelKey: "smsReminders", href: "/sms", icon: MessageSquare, module: "sms" },
    { name: "Chat", labelKey: "chat", href: "/chat", icon: MessageSquare },
    { name: "Website CMS", labelKey: "websiteCms", href: "/website-cms", icon: Layers, module: "website" } ] },
  { id: "reports", en: "Reports", ur: "رپورٹس", items: [
    { name: "Reports", labelKey: "reports", href: "/reports", icon: BarChart3 },
    { name: "Report Builder", labelKey: "reportBuilder", href: "/report-builder", icon: BarChart3 },
    { name: "Owner Reports", labelKey: "ownerReports", href: "/owner-reports", icon: BarChart3 } ] },
  { id: "system", en: "System", ur: "نظام", items: [
    { name: "Customization", labelKey: "customization", href: "/customization", icon: Sparkles },
    { name: "Help Centre", labelKey: "helpCentre", href: "/help", icon: BookOpen } ] },
];
const ALL = GROUPS.flatMap((g) => g.items);
const LS = { fav: "sfm_nav_favourites", recent: "sfm_nav_recent", open: "sfm_nav_open_groups", density: "sfm_nav_density" };
const readLS = <T,>(k: string, fb: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fb; } catch { return fb; } };
const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export interface SidebarProps { isOpen?: boolean; onClose?: () => void; }

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
  const pathname = usePathname();
  const { isViewer, isAuthenticated } = useAuth();
  const { t, language , tl, tlf } = useLanguage();
  const ur = language === "ur";
  const [schoolName, setSchoolName] = useState("");
  const [schoolLogo, setSchoolLogo] = useState<string | null>(null);
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [favourites, setFavourites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [openGroups, setOpenGroups] = useState<string[]>(["main", "fees", "people"]);
  const [compact, setCompact] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const isActive = useCallback((href: string) => href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"), [pathname]);

  useEffect(() => {
    setFavourites(readLS(LS.fav, [])); setRecent(readLS(LS.recent, []));
    setOpenGroups(readLS(LS.open, ["main", "fees", "people"])); setCompact(readLS(LS.density, false));
  }, []);

  // Only fetch school data once signed in: unauthenticated calls just
  // 401 (console noise on the login screen).
  useEffect(() => {
    if (!isAuthenticated) return;
    getModules().then((r) => setModules(r.modules || {})).catch(() => {});
    fetchFromApi<any>("/schools/current").then((r) => setIsSuperAdmin(!!r?.is_super_admin)).catch(() => setIsSuperAdmin(false));
  }, [isAuthenticated]);

  useEffect(() => {
    const active = ALL.find((i) => isActive(i.href));
    if (active) {
      setRecent((prev) => { const next = [active.href, ...prev.filter((h) => h !== active.href)].slice(0, 5); writeLS(LS.recent, next); return next; });
      const g = GROUPS.find((gr) => gr.items.includes(active));
      if (g) setOpenGroups((prev) => prev.includes(g.id) ? prev : [...prev, g.id]);
    }
    const id = setTimeout(() => navRef.current?.querySelector(".sidebar-link.active")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 280);
    return () => clearTimeout(id);
  }, [pathname, isActive]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" && !el.isContentEditable) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === "Escape") { setQuery(""); onClose?.(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fetchProfile = useCallback(() => {
    getSchoolProfile().then((p) => { setSchoolName(p?.school_name || ""); setSchoolLogo(p?.logo_data || null); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (isAuthenticated) fetchProfile();
    const h = (e?: any) => {
      if (e?.detail) {
        if (e.detail.school_name !== undefined) setSchoolName(e.detail.school_name || "");
        if (e.detail.logo_data !== undefined) setSchoolLogo(e.detail.logo_data || null);
      } else fetchProfile();
    };
    window.addEventListener("school-profile-updated", h);
    return () => window.removeEventListener("school-profile-updated", h);
  }, [fetchProfile, isAuthenticated]);

  const visible = useCallback((i: Item) => {
    if (isViewer && ["/fee-submission", "/whatsapp", "/sms"].includes(i.href)) return false;
    if (i.module && modules[i.module] === false) return false;
    return true;
  }, [isViewer, modules]);
  const q = query.trim().toLowerCase();
  const matches = useCallback((i: Item) => !q || i.name.toLowerCase().includes(q) || t(i.labelKey).toLowerCase().includes(q) || (i.keywords || "").includes(q), [q, t]);
  const toggleGroup = (id: string) => setOpenGroups((prev) => { const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]; writeLS(LS.open, next); return next; });
  const toggleFav = (href: string) => setFavourites((prev) => { const next = prev.includes(href) ? prev.filter((x) => x !== href) : [...prev, href]; writeLS(LS.fav, next); return next; });
  const toggleDensity = () => setCompact((prev) => { writeLS(LS.density, !prev); return !prev; });

  const renderItem = (item: Item) => {
    const active = isActive(item.href); const fav = favourites.includes(item.href); const label = t(item.labelKey);
    return (
      <div key={item.href} className="sidebar-row">
        <Link href={item.href} title={label} aria-label={label} aria-current={active ? "page" : undefined}
          className={`sidebar-link${active ? " active" : ""}`} onClick={onClose}>
          <item.icon size={22} aria-hidden="true" /><span className="sidebar-link-label">{tl(String(label ?? ""))}</span>
        </Link>
        <button type="button" className={`sidebar-star${fav ? " on" : ""}`} aria-pressed={fav}
          aria-label={`${fav ? tl("Remove") : tl("Pin")} ${label} ${fav ? "from" : "to"} favourites`} onClick={() => toggleFav(item.href)}>
          <Star size={17} fill={fav ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </div>
    );
  };
  const favItems = useMemo(() => ALL.filter((i) => favourites.includes(i.href) && visible(i) && matches(i)), [favourites, visible, matches]);
  const recentItems = useMemo(() => recent.map((h) => ALL.find((i) => i.href === h)).filter((i): i is Item => !!i && visible(i) && matches(i) && !isActive(i.href)), [recent, visible, matches, isActive]);
  const anyResults = GROUPS.some((g) => g.items.some((i) => visible(i) && matches(i)));

  return (
    <>
      {isOpen && <button type="button" className="sidebar-scrim" aria-label={tl("Close navigation menu")} onClick={onClose} />}
      <aside className={`app-sidebar${isOpen ? " open" : ""}${compact ? " compact" : ""}`} aria-label={t("mainNavigation")}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            {/* School custom logo overrides; default is the Quantum AI Q emblem. */}
            <img src={schoolLogo || LOGO_Q_DATA_URI} alt={tl("School Logo")} width={44} height={44} decoding="async" style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover", background: "#FFFFFF" }} onError={() => setSchoolLogo(null)} />
          </div>
          <div className="sidebar-school-name" title={schoolName || APP_METADATA.name}>{schoolName || APP_METADATA.name}</div>
          <button type="button" className="sidebar-density" onClick={toggleDensity}
            aria-label={compact ? tl("Comfortable density") : tl("Compact density")} title={compact ? tl("Comfortable") : tl("Compact")}>
            {compact ? <Rows2 size={20} /> : <Rows3 size={20} />}
          </button>
        </div>
        <div className="sidebar-search">
          <Search size={20} aria-hidden="true" />
          <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={ur ? "مینیو تلاش کریں…  ( / )" : tl("Search menu…  ( / )")} aria-label={ur ? "مینیو تلاش کریں" : tl("Search menu")} />
          {query && <button type="button" aria-label={tl("Clear search")} onClick={() => setQuery("")}><X size={18} /></button>}
        </div>
        <nav className="sidebar-nav" ref={navRef}>
          {!q && favItems.length > 0 && (
            <section className="sidebar-group">
              <div className="sidebar-group-head static"><Star size={16} /><span>{ur ? "پسندیدہ" : tl("Favourites")}</span></div>
              <div className="sidebar-group-body">{favItems.map(renderItem)}</div>
            </section>)}
          {!q && recentItems.length > 0 && (
            <section className="sidebar-group">
              <div className="sidebar-group-head static"><Clock3 size={16} /><span>{ur ? "حالیہ" : tl("Recent")}</span></div>
              <div className="sidebar-group-body">{recentItems.map(renderItem)}</div>
            </section>)}
          {GROUPS.map((g) => {
            const items = g.items.filter((i) => visible(i) && matches(i));
            if (!items.length) return null;
            const open = !!q || openGroups.includes(g.id);
            return (
              <section key={g.id} className="sidebar-group">
                <button type="button" className="sidebar-group-head" aria-expanded={open} onClick={() => toggleGroup(g.id)}>
                  <span>{ur ? g.ur : g.en}</span>
                  <span className="sidebar-group-count">{items.length}</span>
                  <ChevronDown size={18} className={`sidebar-chevron${open ? " open" : ""}`} aria-hidden="true" />
                </button>
                <div className={`sidebar-group-collapse${open ? " open" : ""}`} aria-hidden={!open}>
                  <div className="sidebar-group-body">{items.map(renderItem)}</div>
                </div>
              </section>
            );
          })}
          {!anyResults && <div className="sidebar-empty">{ur ? "کوئی نتیجہ نہیں ملا" : tl("No menu item matches")} “{query}”</div>}
        </nav>
        {!isViewer && (
          <div className="sidebar-footer">
            {isSuperAdmin && (<div className="sidebar-row">
              <Link href="/super-admin" aria-label={t("superAdminCentre")} aria-current={pathname.startsWith("/super-admin") ? "page" : undefined}
                className={`sidebar-link${pathname.startsWith("/super-admin") ? " active" : ""}`} onClick={onClose}>
                <Star size={22} aria-hidden="true" /><span className="sidebar-link-label">{t("superAdminCentre")}</span>
              </Link>
            </div>)}
            <div className="sidebar-row">
            <Link href="/settings" aria-label={t("settings")} aria-current={pathname.startsWith("/settings") ? "page" : undefined}
              className={`sidebar-link${pathname.startsWith("/settings") ? " active" : ""}`} onClick={onClose}>
              <Settings size={22} aria-hidden="true" /><span className="sidebar-link-label">{t("settings")}</span>
            </Link>
          </div></div>)}
      </aside>
    </>
  );
};
