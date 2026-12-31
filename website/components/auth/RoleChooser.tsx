"use client";

/**
 * Role chooser shown at the root link for signed-out visitors
 * (Fawad, 2026-12-26): Admin / Teacher / Student / Parent as four
 * large, friendly cards. Admin opens the staff sign-in; the other
 * three go to their portal sign-in pages. Signed-in admins never
 * see this — they land on the dashboard as before.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, GraduationCap, BookOpen, HeartHandshake, ArrowRight, Languages } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";

type RoleKey = "admin" | "teacher" | "student" | "parent";
const LAST_ROLE_KEY = "sfm_last_role";

const STR = {
  en: {
    welcome: "Welcome",
    choose: "Who is signing in?",
    sub: "Choose your section to continue.",
    last: "Last used",
    admin: "Admin",
    adminDesc: "School office — fees, students, staff and reports",
    teacher: "Teacher",
    teacherDesc: "My classes, attendance, homework and marks",
    student: "Student",
    studentDesc: "My homework, results, timetable and notices",
    parent: "Parent",
    parentDesc: "My child's fees, attendance, results and notices",
    urdu: "Urdu",
    help: "Don't have a login? Ask the school office — they will give you a username and PIN.",
    schoolSection: "School software",
    ownerNote: "Quantum AI platform owner? Sign in as Admin. After sign-in you enter Platform Control, separate from every school.",
    ownerTitle: "Platform Control — Owner sign in",
    ownerDesc: "Quantum AI owner only. Sign in with your Admin login to control all schools.",
    ownerButton: "Owner sign in",
    ownerHeading: "Platform Control",
    ownerSub: "Owner only. Sign in as Admin to continue to Platform Control.",
  },
  ur: {
    welcome: "خوش آمدید",
    choose: "آپ کون ہیں؟",
    sub: "جاری رکھنے کے لیے اپنا شعبہ منتخب کریں۔",
    last: "آخری استعمال",
    admin: "ایڈمن",
    adminDesc: "اسکول آفس — فیس، طلبہ، عملہ اور رپورٹس",
    teacher: "استاد",
    teacherDesc: "میری کلاسیں، حاضری، ہوم ورک اور نمبر",
    student: "طالب علم",
    studentDesc: "میرا ہوم ورک، نتائج، ٹائم ٹیبل اور نوٹس",
    parent: "والدین",
    parentDesc: "میرے بچے کی فیس، حاضری، نتائج اور نوٹس",
    urdu: "English",
    help: "لاگ ان نہیں ہے؟ اسکول آفس سے رابطہ کریں — وہ آپ کو صارف نام اور پن دیں گے۔",
    schoolSection: "اسکول سافٹ ویئر",
    ownerNote: "کوانٹم اے آئی پلیٹ فارم مالک؟ ایڈمن کے طور پر سائن ان کریں۔ سائن ان کے بعد آپ پلیٹ فارم کنٹرول میں جائیں گے، ہر اسکول سے الگ۔",
    ownerTitle: "پلیٹ فارم کنٹرول — مالک سائن ان",
    ownerDesc: "صرف کوانٹم اے آئی مالک کے لیے۔ تمام اسکولوں کو کنٹرول کرنے کے لیے ایڈمن لاگ ان سے سائن ان کریں۔",
    ownerButton: "مالک سائن ان",
    ownerHeading: "پلیٹ فارم کنٹرول",
    ownerSub: "صرف مالک کے لیے۔ پلیٹ فارم کنٹرول میں جانے کے لیے ایڈمن کے طور پر سائن ان کریں۔",
  },
} as const;

export function RoleChooser({ onAdmin, ownerContext = false }: { onAdmin: () => void; ownerContext?: boolean }) {
  const { language, toggleLanguage , tl, tlf } = useLanguage();
  const s = STR[language === "ur" ? "ur" : "en"];
  const [lastRole, setLastRole] = useState<RoleKey | null>(null);
  const [schoolName, setSchoolName] = useState<string | null>(null);

  useEffect(() => {
    try {
      const r = localStorage.getItem(LAST_ROLE_KEY);
      if (r === "admin" || r === "teacher" || r === "student" || r === "parent") setLastRole(r);
      const cached = localStorage.getItem("sfm_school_name");
      if (cached) setSchoolName(cached);
    } catch {}
  }, []);

  const remember = (r: RoleKey) => {
    try { localStorage.setItem(LAST_ROLE_KEY, r); } catch {}
  };

  const cards: { key: RoleKey; title: string; desc: string; href?: string; icon: React.ReactNode; bg: string; fg: string }[] = [
    { key: "admin", title: s.admin, desc: s.adminDesc, icon: <ShieldCheck size={30} />, bg: "#E0E7FF", fg: "#3730A3" },
    { key: "teacher", title: s.teacher, desc: s.teacherDesc, href: "/teacher", icon: <GraduationCap size={30} />, bg: "#D1FAE5", fg: "#065F46" },
    { key: "student", title: s.student, desc: s.studentDesc, href: "/student", icon: <BookOpen size={30} />, bg: "#FEF3C7", fg: "#92400E" },
    { key: "parent", title: s.parent, desc: s.parentDesc, href: "/parent", icon: <HeartHandshake size={30} />, bg: "#FCE7F3", fg: "#9D174D" },
  ];

  const cardStyle: React.CSSProperties = {
    display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "0.65rem",
    background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 24,
    padding: "1.4rem 1.3rem", textAlign: "start", cursor: "pointer",
    textDecoration: "none", color: "var(--color-text)", width: "100%", minHeight: 168,
    boxShadow: "0 1px 3px rgba(16,24,40,.06)", font: "inherit",
  };

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg)", display: "flex", flexDirection: "column", alignItems: "center", padding: "1.25rem 1rem 2.5rem", boxSizing: "border-box" }}>
      <div style={{ width: "100%", maxWidth: 880, display: "flex", justifyContent: "flex-end" }}>
        <button type="button" onClick={toggleLanguage} aria-label={tl("Switch language")}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0.5rem 1rem", borderRadius: 999, border: "1px solid var(--color-border)", background: "var(--color-card)", color: "var(--color-text)", fontWeight: 700, cursor: "pointer", font: "inherit" }}>
          <Languages size={17} /> {s.urdu}
        </button>
      </div>

      <div style={{ textAlign: "center", margin: "1.2rem 0 1.8rem", maxWidth: 560 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_Q_DATA_URI} alt="" width={76} height={76} style={{ width: 76, height: 76, margin: "0 auto 0.9rem", borderRadius: 20, objectFit: "cover", background: "#FFFFFF", display: "block" }} />
        <p style={{ margin: 0, fontWeight: 700, color: "var(--color-text-secondary)", fontSize: "0.85rem", letterSpacing: ".04em" }}>
          {ownerContext ? "Quantum AI" : (schoolName || tl("School Fee Manager"))}
        </p>
        <h1 style={{ margin: "0.35rem 0 0.4rem", fontSize: "clamp(1.7rem,5vw,2.4rem)", fontWeight: 850, letterSpacing: "-0.02em", color: "var(--color-text)" }}>
          {ownerContext ? s.ownerHeading : `${s.welcome} — ${s.choose}`}
        </h1>
        <p style={{ margin: 0, color: "var(--color-text-secondary)", fontSize: "1rem" }}>{ownerContext ? s.ownerSub : s.sub}</p>
      </div>

      <button type="button" onClick={() => { remember("admin"); onAdmin(); }} aria-label={s.ownerButton}
        style={{ width: "100%", maxWidth: 880, marginBottom: "1.4rem", background: "#020708", color: "#F0FDFA", border: "2px solid #14B8A6", borderRadius: 24, padding: "1.25rem 1.4rem", textAlign: "start", cursor: "pointer", font: "inherit", display: "flex", alignItems: "center", gap: "1rem", minHeight: 96, flexWrap: "wrap", boxSizing: "border-box" }}>
        <span style={{ width: 58, height: 58, borderRadius: "50%", background: "#134E4A", color: "#5EEAD4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><ShieldCheck size={30} /></span>
        <span style={{ flex: "1 1 220px" }}>
          <span style={{ display: "block", fontSize: "1.3rem", fontWeight: 850 }}>{s.ownerTitle}</span>
          <span style={{ display: "block", color: "#CCFBF1", fontSize: "0.95rem", lineHeight: 1.5, marginTop: 4 }}>{s.ownerDesc}</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 850, whiteSpace: "nowrap" }}>{s.ownerButton} <ArrowRight size={18} className="rtl-flip" /></span>
      </button>

      <div style={{ width: "100%", maxWidth: 880, marginBottom: "0.8rem", fontWeight: 850, color: "var(--color-text)", fontSize: "1.05rem" }}>
        {s.schoolSection}
      </div>
      <div style={{ width: "100%", maxWidth: 880, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: "1rem" }}>
        {cards.map((c) => {
          const inner = (
            <>
              <span style={{ width: 58, height: 58, borderRadius: "50%", background: c.bg, color: c.fg, display: "flex", alignItems: "center", justifyContent: "center" }}>{c.icon}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: "1.3rem", fontWeight: 800 }}>{c.title}</span>
                {lastRole === c.key && (
                  <span style={{ fontSize: "0.72rem", fontWeight: 800, background: "var(--color-ink)", color: "var(--color-on-primary)", borderRadius: 999, padding: "0.18rem 0.6rem" }}>{s.last}</span>
                )}
              </span>
              <span style={{ color: "var(--color-text-secondary)", fontSize: "0.95rem", lineHeight: 1.5, flex: 1 }}>{tl(String(c.desc ?? ""))}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800, color: "var(--color-text)" }}>
                {c.title} <ArrowRight size={17} className="rtl-flip" />
              </span>
            </>
          );
          return c.href ? (
            <Link key={c.key} href={c.href} style={cardStyle} onClick={() => remember(c.key)} aria-label={c.title}>{inner}</Link>
          ) : (
            <button key={c.key} type="button" style={cardStyle} onClick={() => { remember(c.key); onAdmin(); }} aria-label={c.title}>{inner}</button>
          );
        })}
      </div>

      <p style={{ marginTop: "1.8rem", color: "var(--color-text-secondary)", fontSize: "0.9rem", textAlign: "center", maxWidth: 520 }}>{s.help}</p>
    </div>
  );
}
