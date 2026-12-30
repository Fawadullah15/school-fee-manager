"use client";

import type { CSSProperties } from "react";
import {
  LayoutDashboard, Users, Layers, CalendarCheck, Wallet, QrCode,
  MessageCircle, Clock, BarChart3, Languages, DatabaseBackup, ShieldCheck,
  GraduationCap, BookOpen, HeartHandshake, Settings2, PlayCircle,
  ArrowRight, CheckCircle2, Sparkles,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";

/**
 * Public landing page. Premium colourful bento design (cream, coral,
 * amber, sky, mint, lilac) matching the client demo PDF. Full
 * English/Urdu toggle, Urdu RTL with Nastaliq. Copy meaning unchanged,
 * no prices/results/savings/partnership claims; WhatsApp is a manual
 * deep link; GSM SMS only in desktop app; demo links labelled demo.
 */

const ink = "#17202B";
const muted = "#46536A";
const cream = "#FFF8EE";

const wrap: CSSProperties = { maxWidth: 1120, margin: "0 auto", padding: "0 1.25rem" };
const section: CSSProperties = { padding: "3.5rem 0" };
const h2: CSSProperties = { fontSize: "clamp(1.7rem, 4vw, 2.3rem)", letterSpacing: "-0.02em", margin: "0 0 0.5rem", color: ink, fontWeight: 800 };
const lead: CSSProperties = { color: muted, maxWidth: 680, margin: "0 0 2rem", fontSize: "1.05rem" };
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: "1rem" };

const btnPrimary: CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "0.5rem",
  minHeight: 52, padding: "0.8rem 1.7rem", backgroundColor: ink, color: "#FFFFFF",
  borderRadius: 999, fontWeight: 700, textDecoration: "none", fontSize: "1rem",
  boxShadow: "0 10px 24px rgba(23,32,43,0.22)",
};
const btnOutline: CSSProperties = {
  ...btnPrimary, backgroundColor: "#FFFFFF", color: ink,
  border: "2px solid #E7DCC8", boxShadow: "none",
};

/* Bento palette: card tint, icon badge, icon colour (AA on tint). */
const PALETTE = [
  { bg: "#FFE9E4", badge: "#FFD2C7", icon: "#9A3412" },
  { bg: "#E3F2FD", badge: "#BBDEFB", icon: "#0B4F8A" },
  { bg: "#FFF3D6", badge: "#FFE3A3", icon: "#8A5A00" },
  { bg: "#E2F5EA", badge: "#B9E7CC", icon: "#0B5C36" },
  { bg: "#EFE7FB", badge: "#DCCBFA", icon: "#4C2A85" },
  { bg: "#FDE7F1", badge: "#F9C6DE", icon: "#8A1C4F" },
];
const FEATURE_ICONS = [
  LayoutDashboard, Users, Layers, CalendarCheck, Wallet, QrCode,
  MessageCircle, Clock, BarChart3, Languages, DatabaseBackup, ShieldCheck,
];
const STEP_ICONS = [Settings2, CalendarCheck, Wallet, BarChart3];
const ROLE_ICONS = [ShieldCheck, GraduationCap, BookOpen, HeartHandshake];

const LANDING_CSS = `
  .sfm-card { transition: transform .22s ease, box-shadow .22s ease; }
  .sfm-card:hover { transform: translateY(-5px); box-shadow: 0 18px 36px rgba(23,32,43,.14); }
  .sfm-btn { transition: transform .18s ease, box-shadow .18s ease; }
  .sfm-btn:hover { transform: translateY(-2px); }
  .sfm-navlink:hover { text-decoration: underline; text-underline-offset: 4px; }
  @media (prefers-reduced-motion: reduce) {
    .sfm-card, .sfm-btn { transition: none; }
    .sfm-card:hover, .sfm-btn:hover { transform: none; }
  }
`;

const STR = {
  en: {
    brand: "School Fee Manager",
    navFeatures: "Features",
    navHow: "How it works",
    navDemo: "Demo & guide",
    navContact: "Contact",
    toggleLabel: "Urdu",
    toggleAria: "Switch to Urdu",
    eyebrow: "For school offices in Pakistan",
    heroTitle: "Monthly fees, receipts and dues — in one simple place.",
    heroLead:
      "School Fee Manager helps your office generate monthly fees, collect at the counter by Cash, Bank or Easypaisa, print receipts with QR codes, and follow up dues — in English or Urdu.",
    tryDemo: "Try the demo",
    talkToUs: "Talk to us",
    heroNote:
      "Your school owns its data and can export it any time. Admin, Teacher, Student and Parent each have their own sign-in.",
    featuresTitle: "What it does",
    featuresLead:
      "Built around the monthly fee cycle a school office already runs — no extra steps added for show.",
    featuresNote:
      "Note: GSM SMS reminders work only in the desktop app with a GSM device attached to that computer. WhatsApp messages open ready to send and are sent by you, one tap at a time.",
    howTitle: "How it works",
    howLead: "Four steps, repeated every month.",
    demoTitle: "See it before you decide",
    demoLead:
      "Open the labelled demo portals with sample data, or read the help guide. Nothing in the demo is real school data.",
    liveDemo: "Live demo",
    liveDemoText:
      "Try a sample school with demo data. Nothing you enter there is real school data.",
    openDemo: "Open demo",
    userGuide: "User guide",
    userGuideText:
      "A short, easy-words guide for office staff, in English with Urdu help where it matters.",
    readGuide: "Read guide",
    videoTitle: "Video walkthrough",
    videoText:
      "A short video showing monthly generation, counter collection and a printed receipt.",
    studentView: "See student view",
    contactTitle: "Want this for your school?",
    contactLead:
      "Tell us your school name, city and roughly how many students you have, and we will explain the next steps. Pricing is shared on request — nothing is charged from this page.",
    contactLine:
      "Quantum AI, Peshawar. Message us on WhatsApp at +92 314 1976210 and ask for a live demo for your school. Please WhatsApp first.",
    whatsappCta: "WhatsApp Quantum AI",
    seeHow: "See how it works",
    footer:
      "School Fee Manager — fee generation, counter collection, receipts, dues, expenses and reports for school offices.",
    features: [
      ["Dashboard at a glance", "See collected, pending and overdue fees for the month on one screen, so the office knows where things stand."],
      ["Students, classes & siblings", "Student records by class and section, with sibling links and concessions (discounts) applied where the school allows them."],
      ["Fee heads & class structures", "Set up fee heads (for example tuition or transport) and a fee structure for each class, instead of typing amounts again every month."],
      ["Monthly fee generation", "Generate the month's fees for a class or the whole school in one run, with a preview before anything is saved."],
      ["Counter collection", "Collect fees at the counter by Cash, Bank or Easypaisa, and record part-payments against a student's dues."],
      ["Receipts & vouchers with QR", "Print receipts and fee vouchers with a QR code, so a payment can be checked quickly later."],
      ["WhatsApp reminder link", "Open a ready-made WhatsApp message for a parent and tap send yourself. It is a manual deep link, not automatic sending."],
      ["Dues & ageing", "See who still owes, how old each due is, and class-wise dues summaries for follow-up."],
      ["Expenses & reports", "Record school expenses and view collection and financial reports for the period you choose."],
      ["English / Urdu (RTL)", "Switch the interface between English and Urdu with right-to-left layout, so staff can work in the language they prefer."],
      ["Bulk import, backup & restore", "Import students in bulk instead of typing one by one, and keep backups you can restore if something goes wrong."],
      ["Roles for your team", "Admin, Teacher, Student and Parent each have their own sign-in, so each person sees only what their role needs."],
    ] as [string, string][],
    steps: [
      ["1. Set up your school", "Add classes, fee heads and each class's fee structure once. Import your student list in bulk or add students one by one."],
      ["2. Generate the month's fees", "Preview the month, then generate vouchers for a class or the whole school. Sibling concessions are applied as set up."],
      ["3. Collect at the counter", "Take Cash, Bank or Easypaisa payments, print the receipt with QR, and send the parent a WhatsApp message if you wish."],
      ["4. Follow up dues", "Check the dues and ageing lists, record expenses, and review reports at month end."],
    ] as [string, string][],
  },
  ur: {
    brand: "اسکول فیس مینیجر",
    navFeatures: "خصوصیات",
    navHow: "طریقہ کار",
    navDemo: "ڈیمو و رہنما",
    navContact: "رابطہ",
    toggleLabel: "English",
    toggleAria: "Switch to English",
    eyebrow: "پاکستان کے اسکول دفاتر کے لیے",
    heroTitle: "ماہانہ فیس، رسیدیں اور بقایاجات — ایک ہی آسان جگہ پر۔",
    heroLead:
      "اسکول فیس مینیجر آپ کے دفتر کو ماہانہ فیس تیار کرنے، کاؤنٹر پر نقد، بینک یا ایزی پیسہ سے وصولی، QR کوڈ والی رسیدیں چھاپنے اور بقایاجات کی پیروی میں مدد دیتا ہے — انگریزی یا اردو میں۔",
    tryDemo: "ڈیمو آزمائیں",
    talkToUs: "ہم سے بات کریں",
    heroNote:
      "آپ کا اسکول اپنے ڈیٹا کا مالک ہے اور اسے کسی بھی وقت برآمد کر سکتا ہے۔ ایڈمن، استاد، طالب علم اور والدین ہر ایک کا اپنا لاگ ان ہے۔",
    featuresTitle: "یہ کیا کرتا ہے",
    featuresLead:
      "اس ماہانہ فیس چکر کے گرد بنایا گیا ہے جو اسکول دفتر پہلے سے چلاتا ہے — دکھاوے کے لیے کوئی اضافی قدم نہیں۔",
    featuresNote:
      "نوٹ: GSM SMS یاد دہانیاں صرف ڈیسک ٹاپ ایپ میں اس کمپیوٹر سے منسلک GSM آلے کے ساتھ کام کرتی ہیں۔ واٹس ایپ پیغامات بھیجنے کے لیے تیار کھلتے ہیں اور آپ خود ایک ایک ٹیپ سے بھیجتے ہیں۔",
    howTitle: "طریقہ کار",
    howLead: "چار قدم، ہر مہینے دہرائے جاتے ہیں۔",
    demoTitle: "فیصلے سے پہلے دیکھ لیں",
    demoLead:
      "نمونہ ڈیٹا والے لیبل شدہ ڈیمو پورٹل کھولیں، یا مدد رہنما پڑھیں۔ ڈیمو میں کچھ بھی اصل اسکول ڈیٹا نہیں ہے۔",
    liveDemo: "لائیو ڈیمو",
    liveDemoText:
      "ڈیمو ڈیٹا والا نمونہ اسکول آزمائیں۔ وہاں آپ جو بھی درج کریں وہ اصل اسکول ڈیٹا نہیں ہے۔",
    openDemo: "ڈیمو کھولیں",
    userGuide: "صارف رہنما",
    userGuideText:
      "دفتر عملے کے لیے مختصر، آسان الفاظ والا رہنما، انگریزی میں اور جہاں ضرورت ہو اردو مدد کے ساتھ۔",
    readGuide: "رہنما پڑھیں",
    videoTitle: "ویڈیو جائزہ",
    videoText:
      "ایک مختصر ویڈیو جس میں ماہانہ تیاری، کاؤنٹر وصولی اور چھپی رسید دکھائی گئی ہے۔",
    studentView: "طالب علم منظر دیکھیں",
    contactTitle: "یہ اپنے اسکول کے لیے چاہتے ہیں؟",
    contactLead:
      "ہمیں اپنے اسکول کا نام، شہر اور تقریباً طلبہ کی تعداد بتائیں، ہم اگلے قدم سمجھا دیں گے۔ قیمت درخواست پر بتائی جاتی ہے — اس صفحے سے کچھ وصول نہیں کیا جاتا۔",
    contactLine:
      "Quantum AI، پشاور۔ واٹس ایپ پر +92 314 1976210 پر پیغام بھیجیں اور اپنے اسکول کے لیے لائیو ڈیمو مانگیں۔ براہ کرم پہلے واٹس ایپ کریں۔",
    whatsappCta: "Quantum AI کو واٹس ایپ کریں",
    seeHow: "طریقہ کار دیکھیں",
    footer:
      "اسکول فیس مینیجر — اسکول دفاتر کے لیے فیس تیاری، کاؤنٹر وصولی، رسیدیں، بقایاجات، اخراجات اور رپورٹس۔",
    features: [
      ["ایک نظر میں ڈیش بورڈ", "مہینے کی وصول شدہ، زیر التوا اور تاخیر شدہ فیس ایک اسکرین پر دیکھیں، تاکہ دفتر کو صورتحال معلوم رہے۔"],
      ["طلبہ، جماعتیں و بہن بھائی", "جماعت اور سیکشن کے لحاظ سے طالب علم ریکارڈ، بہن بھائی تعلقات اور جہاں اسکول اجازت دے وہاں رعایتیں لاگو۔"],
      ["فیس مدات و جماعت ساخت", "فیس مدات (مثلاً ٹیوشن یا ٹرانسپورٹ) اور ہر جماعت کی فیس ساخت ایک بار ترتیب دیں، ہر مہینے رقوم دوبارہ لکھنے کے بجائے۔"],
      ["ماہانہ فیس تیاری", "ایک جماعت یا پورے اسکول کی مہینے کی فیس ایک ہی بار میں تیار کریں، کچھ محفوظ ہونے سے پہلے پیش منظر کے ساتھ۔"],
      ["کاؤنٹر وصولی", "کاؤنٹر پر نقد، بینک یا ایزی پیسہ سے فیس وصول کریں اور طالب علم کے بقایاجات کے خلاف جزوی ادائیگیاں درج کریں۔"],
      ["QR والی رسیدیں و واؤچرز", "QR کوڈ والی رسیدیں اور فیس واؤچرز چھاپیں، تاکہ ادائیگی بعد میں جلدی جانچی جا سکے۔"],
      ["واٹس ایپ یاد دہانی لنک", "والدین کے لیے تیار واٹس ایپ پیغام کھولیں اور خود بھیجیں دبائیں۔ یہ دستی لنک ہے، خودکار ارسال نہیں۔"],
      ["بقایاجات و تاخیر مدت", "دیکھیں کس کے ذمے ابھی بقایا ہے، ہر بقایا کتنا پرانا ہے، اور پیروی کے لیے جماعت وار بقایاجات خلاصے۔"],
      ["اخراجات و رپورٹس", "اسکول اخراجات درج کریں اور اپنی منتخب مدت کی وصولی و مالی رپورٹس دیکھیں۔"],
      ["انگریزی / اردو (دائیں سے بائیں)", "انٹرفیس انگریزی اور اردو کے درمیان دائیں سے بائیں لے آؤٹ کے ساتھ تبدیل کریں، تاکہ عملہ اپنی پسندیدہ زبان میں کام کر سکے۔"],
      ["اجتماعی درآمد، بیک اپ و بحالی", "طلبہ ایک ایک لکھنے کے بجائے اجتماعی درآمد کریں، اور ایسے بیک اپ رکھیں جو کچھ غلط ہونے پر بحال ہو سکیں۔"],
      ["آپ کی ٹیم کے کردار", "ایڈمن، استاد، طالب علم اور والدین ہر ایک کا اپنا لاگ ان ہے، تاکہ ہر شخص صرف وہی دیکھے جو اس کے کردار کے لیے ضروری ہے۔"],
    ] as [string, string][],
    steps: [
      ["1۔ اپنا اسکول ترتیب دیں", "جماعتیں، فیس مدات اور ہر جماعت کی فیس ساخت ایک بار شامل کریں۔ اپنی طالب علم فہرست اجتماعی درآمد کریں یا طلبہ ایک ایک شامل کریں۔"],
      ["2۔ مہینے کی فیس تیار کریں", "مہینے کا پیش منظر دیکھیں، پھر ایک جماعت یا پورے اسکول کے واؤچرز تیار کریں۔ بہن بھائی رعایتیں ترتیب کے مطابق لاگو ہوتی ہیں۔"],
      ["3۔ کاؤنٹر پر وصول کریں", "نقد، بینک یا ایزی پیسہ ادائیگیاں لیں، QR والی رسید چھاپیں، اور چاہیں تو والدین کو واٹس ایپ پیغام بھیجیں۔"],
      ["4۔ بقایاجات کی پیروی کریں", "بقایاجات اور تاخیر فہرستیں دیکھیں، اخراجات درج کریں اور مہینے کے اختتام پر رپورٹس کا جائزہ لیں۔"],
    ] as [string, string][],
  },
} as const;

export default function LandingClient() {
  const { language, toggleLanguage, tl } = useLanguage();
  const s = STR[language];
  const isUrdu = language === "ur";
  const page: CSSProperties = {
    fontFamily: isUrdu
      ? 'var(--font-nastaliq), "Noto Nastaliq Urdu", "Noto Naskh Arabic", "Geeza Pro", sans-serif'
      : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    color: ink,
    backgroundColor: cream,
    lineHeight: isUrdu ? 1.9 : 1.6,
    overflowX: "hidden",
  };
  const navLink: CSSProperties = {
    color: ink, minHeight: 44, display: "inline-flex", alignItems: "center",
    fontWeight: 600, textDecoration: "none",
  };
  const roles = isUrdu
    ? ["ایڈمن", "استاد", "طالب علم", "والدین"]
    : ["Admin", "Teacher", "Student", "Parent"];

  const featureCard = (title: string, text: string, i: number) => {
    const pal = PALETTE[i % PALETTE.length];
    const Icon = FEATURE_ICONS[i % FEATURE_ICONS.length];
    return (
      <article
        key={title}
        className="sfm-card"
        style={{
          backgroundColor: pal.bg, borderRadius: 24, padding: "1.5rem",
          border: "1px solid rgba(23,32,43,0.06)",
          boxShadow: "0 6px 18px rgba(23,32,43,0.07)",
        }}
      >
        <div style={{
          width: 52, height: 52, borderRadius: 16, backgroundColor: pal.badge,
          display: "flex", alignItems: "center", justifyContent: "center",
          marginBottom: "1rem",
        }}>
          <Icon size={27} color={pal.icon} strokeWidth={2.2} aria-hidden />
        </div>
        <h3 style={{ fontSize: "1.12rem", margin: "0 0 0.45rem", color: ink, fontWeight: 800 }}>{title}</h3>
        <p style={{ color: muted, fontSize: "0.97rem", margin: 0 }}>{text}</p>
      </article>
    );
  };

  return (
    <main style={page}>
      <style>{LANDING_CSS}</style>

      {/* Header */}
      <header style={{ padding: "1rem 0" }}>
        <div style={{ ...wrap, display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.6rem", fontSize: "1.15rem", fontWeight: 800 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_Q_DATA_URI} alt="" width={44} height={44} style={{ width: 44, height: 44, borderRadius: 12, objectFit: "cover", backgroundColor: "#FFFFFF" }} />
            {s.brand}
          </span>
          <nav aria-label={tl("Landing")} style={{ display: "flex", flexWrap: "wrap", gap: "1.1rem", alignItems: "center" }}>
            <a href="#features" className="sfm-navlink" style={navLink}>{s.navFeatures}</a>
            <a href="#how-it-works" className="sfm-navlink" style={navLink}>{s.navHow}</a>
            <a href="#demo" className="sfm-navlink" style={navLink}>{s.navDemo}</a>
            <a href="#contact" className="sfm-navlink" style={navLink}>{s.navContact}</a>
            <button
              type="button" onClick={toggleLanguage} aria-label={s.toggleAria}
              style={{
                minHeight: 44, minWidth: 44, padding: "0.45rem 1.2rem", borderRadius: 999,
                border: `2px solid ${ink}`, backgroundColor: "#FFFFFF", color: ink,
                fontWeight: 700, fontSize: "0.95rem", cursor: "pointer",
                fontFamily: isUrdu
                  ? '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                  : 'var(--font-nastaliq), "Noto Nastaliq Urdu", "Noto Naskh Arabic", sans-serif',
              }}
            >
              {s.toggleLabel}
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section style={{ padding: "2.5rem 0 3.5rem" }}>
        <div style={wrap}>
          <div style={{
            background: "linear-gradient(135deg, #FFE9E4 0%, #FFF3D6 45%, #E3F2FD 100%)",
            borderRadius: 32, padding: "clamp(1.75rem, 5vw, 3.5rem)",
            border: "1px solid rgba(23,32,43,0.06)",
            boxShadow: "0 20px 44px rgba(23,32,43,0.10)",
          }}>
            <p style={{
              display: "inline-flex", alignItems: "center", gap: "0.45rem",
              backgroundColor: "#FFFFFF", color: "#9A3412", fontWeight: 700,
              borderRadius: 999, padding: "0.35rem 1rem", fontSize: "0.88rem",
              margin: "0 0 1.25rem",
            }}>
              <Sparkles size={17} aria-hidden /> {s.eyebrow}
            </p>
            <h1 style={{
              fontSize: "clamp(2rem, 5.5vw, 3.3rem)", lineHeight: isUrdu ? 1.7 : 1.12,
              letterSpacing: "-0.02em", margin: "0 0 1rem", maxWidth: 800, fontWeight: 800,
            }}>
              {s.heroTitle}
            </h1>
            <p style={{ ...lead, fontSize: "1.13rem", marginBottom: "1.75rem" }}>{s.heroLead}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.8rem" }}>
              <a href="/try-demo" className="sfm-btn" style={btnPrimary}>
                {s.tryDemo} <ArrowRight size={19} aria-hidden style={{ transform: isUrdu ? "scaleX(-1)" : undefined }} />
              </a>
              <a href="#contact" className="sfm-btn" style={btnOutline}>{s.talkToUs}</a>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem", marginTop: "1.75rem" }}>
              {roles.map((role, i) => {
                const Icon = ROLE_ICONS[i];
                const pal = PALETTE[i % PALETTE.length];
                return (
                  <span key={role} style={{
                    display: "inline-flex", alignItems: "center", gap: "0.5rem",
                    backgroundColor: "#FFFFFF", borderRadius: 999, padding: "0.45rem 1rem",
                    fontWeight: 700, fontSize: "0.95rem", color: ink,
                    boxShadow: "0 4px 12px rgba(23,32,43,0.08)",
                  }}>
                    <span style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: pal.badge, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon size={16} color={pal.icon} aria-hidden />
                    </span>
                    {role}
                  </span>
                );
              })}
            </div>
            <p style={{ color: muted, marginTop: "1.25rem", marginBottom: 0, display: "flex", gap: "0.5rem", alignItems: "flex-start" }}>
              <CheckCircle2 size={20} color="#0B5C36" aria-hidden style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{s.heroNote}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" style={section}>
        <div style={wrap}>
          <h2 style={h2}>{s.featuresTitle}</h2>
          <p style={lead}>{s.featuresLead}</p>
          <div style={grid}>
            {s.features.map(([title, text], i) => featureCard(title, text, i))}
          </div>
          <p style={{
            color: muted, marginTop: "1.5rem", backgroundColor: "#FFFFFF",
            border: "1px solid #EFE3CE", borderRadius: 16, padding: "1rem 1.25rem",
          }}>
            {s.featuresNote}
          </p>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" style={{ ...section, backgroundColor: "#FFFFFF" }}>
        <div style={wrap}>
          <h2 style={h2}>{s.howTitle}</h2>
          <p style={lead}>{s.howLead}</p>
          <div style={grid}>
            {s.steps.map(([title, text], i) => {
              const pal = PALETTE[(i + 2) % PALETTE.length];
              const Icon = STEP_ICONS[i % STEP_ICONS.length];
              return (
                <article key={title} className="sfm-card" style={{
                  backgroundColor: pal.bg, borderRadius: 24, padding: "1.5rem",
                  border: "1px solid rgba(23,32,43,0.06)",
                  boxShadow: "0 6px 18px rgba(23,32,43,0.07)",
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
                    <span style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: pal.badge, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon size={27} color={pal.icon} strokeWidth={2.2} aria-hidden />
                    </span>
                    <span style={{ fontSize: "2rem", fontWeight: 800, color: pal.icon, opacity: 0.35, lineHeight: 1 }}>{i + 1}</span>
                  </div>
                  <h3 style={{ fontSize: "1.12rem", margin: "0 0 0.45rem", fontWeight: 800 }}>{title}</h3>
                  <p style={{ color: muted, fontSize: "0.97rem", margin: 0 }}>{text}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Demo / guide */}
      <section id="demo" style={section}>
        <div style={wrap}>
          <h2 style={h2}>{s.demoTitle}</h2>
          <p style={lead}>{s.demoLead}</p>
          <div style={grid}>
            {[
              { title: s.liveDemo, text: s.liveDemoText, href: "/try-demo", cta: s.openDemo, Icon: PlayCircle, pal: PALETTE[3] },
              { title: s.userGuide, text: s.userGuideText, href: "/help", cta: s.readGuide, Icon: BookOpen, pal: PALETTE[1] },
              { title: s.videoTitle, text: s.videoText, href: "/student?demo=1", cta: s.studentView, Icon: GraduationCap, pal: PALETTE[4] },
            ].map(({ title, text, href, cta, Icon, pal }) => (
              <article key={title} className="sfm-card" style={{
                backgroundColor: "#FFFFFF", borderRadius: 24, padding: "1.5rem",
                border: "1px solid #EFE3CE", boxShadow: "0 6px 18px rgba(23,32,43,0.07)",
              }}>
                <div style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: pal.badge, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "1rem" }}>
                  <Icon size={27} color={pal.icon} strokeWidth={2.2} aria-hidden />
                </div>
                <h3 style={{ fontSize: "1.12rem", margin: "0 0 0.45rem", fontWeight: 800 }}>{title}</h3>
                <p style={{ color: muted, fontSize: "0.97rem", margin: 0 }}>{text}</p>
                <p style={{ margin: "1.1rem 0 0" }}>
                  <a href={href} className="sfm-btn" style={{ ...btnOutline, minHeight: 48, backgroundColor: pal.bg, border: "none" }}>{cta}</a>
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Contact CTA */}
      <section id="contact" style={{ padding: "0 0 3.5rem" }}>
        <div style={wrap}>
          <div style={{
            background: "linear-gradient(135deg, #17202B 0%, #243447 100%)",
            borderRadius: 32, padding: "clamp(1.75rem, 5vw, 3rem)", color: "#FFFFFF",
            boxShadow: "0 20px 44px rgba(23,32,43,0.25)",
          }}>
            <h2 style={{ ...h2, color: "#FFFFFF" }}>{s.contactTitle}</h2>
            <p style={{ color: "#D7DEE8", maxWidth: 640, margin: "0 0 1.25rem", fontSize: "1.05rem" }}>{s.contactLead}</p>
            <p style={{ margin: "0 0 1.5rem", color: "#FFFFFF", fontWeight: 600 }}>{s.contactLine}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.8rem" }}>
              <a href="https://wa.me/923141976210" target="_blank" rel="noopener noreferrer" className="sfm-btn"
                style={{ ...btnPrimary, backgroundColor: "#25D366", color: "#0B2E1A", boxShadow: "0 10px 24px rgba(37,211,102,0.35)" }}>
                <MessageCircle size={20} aria-hidden /> {s.whatsappCta}
              </a>
              <a href="/help" className="sfm-btn"
                style={{ ...btnOutline, backgroundColor: "transparent", color: "#FFFFFF", border: "2px solid rgba(255,255,255,0.55)" }}>
                {s.seeHow}
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer style={{ borderTop: "1px solid #EFE3CE", padding: "1.75rem 0 2.5rem", color: muted, fontSize: "0.95rem" }}>
        <div style={{ ...wrap, display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.6rem", fontWeight: 800, color: ink }}>
            <span style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "#FFD2C7", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <GraduationCap size={20} color="#9A3412" aria-hidden />
            </span>
            {s.brand}
          </span>
          <p style={{ margin: 0, maxWidth: 640 }}>{s.footer}</p>
        </div>
      </footer>
    </main>
  );
}
