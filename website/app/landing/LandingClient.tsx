"use client";

import type { CSSProperties } from "react";
import { useLanguage } from "@/lib/i18n-context";

/**
 * Public landing page (client part). Phase 3: full English/Urdu
 * toggle end to end — every string below exists in both languages,
 * Urdu switches the document to RTL with Nastaliq (globals.css),
 * and the choice persists via LanguageProvider (sfm_language), so
 * the pre-paint script restores it on the next visit. Copy meaning
 * is unchanged from the English original; no new claims.
 * Honesty rules: no prices/results/savings/partnership claims;
 * WhatsApp is a manual deep link; GSM SMS only in the desktop app
 * with a GSM device; demo links are labelled demo portals.
 */

const colors = {
  primary: "var(--color-ink)",
  primaryHover: "var(--color-ink-hover)",
  onPrimary: "var(--color-on-primary)",
  navy: "var(--color-sidebar)",
  onNavy: "var(--color-sidebar-text)",
  surface: "var(--color-bg)",
  card: "var(--color-card)",
  border: "var(--color-border)",
  text: "var(--color-text)",
  textSecondary: "var(--color-text-secondary)",
  accent: "var(--color-accent)",
  success: "var(--color-success)",
};

const wrap: CSSProperties = {
  maxWidth: 1080,
  margin: "0 auto",
  padding: "0 1.25rem",
};

const section: CSSProperties = { padding: "3rem 0" };

const h2: CSSProperties = {
  fontSize: "1.6rem",
  letterSpacing: "-0.02em",
  margin: "0 0 0.5rem",
};

const lead: CSSProperties = {
  color: colors.textSecondary,
  maxWidth: 680,
  margin: "0 0 1.75rem",
};

const grid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))",
  gap: "1rem",
};

const card: CSSProperties = {
  backgroundColor: colors.card,
  border: `1px solid ${colors.border}`,
  borderRadius: "var(--radius-lg)",
  padding: "1.25rem",
  boxShadow: "0 1px 3px 0 rgba(15, 23, 42, 0.06)",
};

const cardTitle: CSSProperties = {
  fontSize: "1.02rem",
  margin: "0 0 0.4rem",
};

const cardText: CSSProperties = {
  color: colors.textSecondary,
  fontSize: "0.92rem",
  margin: 0,
};

const btnPrimary: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 48,
  padding: "0.7rem 1.4rem",
  backgroundColor: colors.primary,
  color: colors.onPrimary,
  borderRadius: 999,
  fontWeight: 600,
  textDecoration: "none",
};

const btnOutline: CSSProperties = {
  ...btnPrimary,
  backgroundColor: colors.card,
  color: colors.text,
  border: `1px solid ${colors.border}`,
};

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
      ["Roles for your team", "Admin, Cashier and Viewer roles, so each person sees and does only what their job needs."],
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
      ["آپ کی ٹیم کے کردار", "ایڈمن، کیشیئر اور ناظر کردار، تاکہ ہر شخص صرف وہی دیکھے اور کرے جو اس کے کام کے لیے ضروری ہے۔"],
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
  const { language, toggleLanguage , tl, tlf } = useLanguage();
  const s = STR[language];
  const isUrdu = language === "ur";
  const page: CSSProperties = {
    fontFamily: isUrdu
      ? 'var(--font-nastaliq), "Noto Nastaliq Urdu", "Noto Naskh Arabic", "Geeza Pro", sans-serif'
      : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    color: colors.text,
    backgroundColor: colors.surface,
    lineHeight: isUrdu ? 1.9 : 1.6,
    overflowX: "hidden",
  };
  const navLink: CSSProperties = {
    color: colors.onNavy,
    minHeight: 44,
    display: "inline-flex",
    alignItems: "center",
  };

  return (
    <main style={page}>
      {/* Header */}
      <header
        style={{
          backgroundColor: colors.navy,
          color: colors.onNavy,
          padding: "1rem 0",
        }}
      >
        <div
          style={{
            ...wrap,
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <strong style={{ fontSize: "1.1rem" }}>{s.brand}</strong>
          <nav
            aria-label={tl("Landing")}
            style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center" }}
          >
            <a href="#features" style={navLink}>
              {s.navFeatures}
            </a>
            <a href="#how-it-works" style={navLink}>
              {s.navHow}
            </a>
            <a href="#demo" style={navLink}>
              {s.navDemo}
            </a>
            <a href="#contact" style={navLink}>
              {s.navContact}
            </a>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={s.toggleAria}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: "0.45rem 1.1rem",
                borderRadius: 999,
                border: `1px solid ${colors.onNavy}`,
                backgroundColor: "transparent",
                color: colors.onNavy,
                fontWeight: 700,
                fontSize: "0.95rem",
                cursor: "pointer",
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
      <section style={{ ...section, paddingTop: "3.5rem" }}>
        <div style={wrap}>
          <p
            style={{
              color: colors.text,
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              fontSize: "0.8rem",
              margin: "0 0 0.75rem",
            }}
          >
            {s.eyebrow}
          </p>
          <h1
            style={{
              fontSize: "clamp(1.9rem, 5vw, 2.9rem)",
              lineHeight: isUrdu ? 1.7 : 1.15,
              letterSpacing: "-0.02em",
              margin: "0 0 1rem",
              maxWidth: 760,
            }}
          >
            {s.heroTitle}
          </h1>
          <p style={{ ...lead, fontSize: "1.08rem" }}>{s.heroLead}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            {/* Labelled demo portals (sample data). */}
            <a href="/teacher?demo=1" style={btnPrimary}>
              {s.tryDemo}
            </a>
            <a href="#contact" style={btnOutline}>
              {s.talkToUs}
            </a>
          </div>
          <p style={{ color: colors.textSecondary, marginTop: "1rem" }}>{s.heroNote}</p>
        </div>
      </section>

      {/* Features */}
      <section id="features" style={{ ...section, backgroundColor: "#FFFFFF" }}>
        <div style={wrap}>
          <h2 style={h2}>{s.featuresTitle}</h2>
          <p style={lead}>{s.featuresLead}</p>
          <div style={grid}>
            {s.features.map(([title, text]) => (
              <article key={title} style={card}>
                <h3 style={cardTitle}>{title}</h3>
                <p style={cardText}>{text}</p>
              </article>
            ))}
          </div>
          <p style={{ color: colors.textSecondary, marginTop: "1.25rem" }}>{s.featuresNote}</p>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" style={section}>
        <div style={wrap}>
          <h2 style={h2}>{s.howTitle}</h2>
          <p style={lead}>{s.howLead}</p>
          <div style={grid}>
            {s.steps.map(([title, text]) => (
              <article key={title} style={card}>
                <h3 style={cardTitle}>{title}</h3>
                <p style={cardText}>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Demo / guide */}
      <section id="demo" style={{ ...section, backgroundColor: colors.card }}>
        <div style={wrap}>
          <h2 style={h2}>{s.demoTitle}</h2>
          <p style={lead}>{s.demoLead}</p>
          <div style={grid}>
            <article style={card}>
              <h3 style={cardTitle}>{s.liveDemo}</h3>
              <p style={cardText}>{s.liveDemoText}</p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="/parent?demo=1" style={btnOutline}>
                  {s.openDemo}
                </a>
              </p>
            </article>
            <article style={card}>
              <h3 style={cardTitle}>{s.userGuide}</h3>
              <p style={cardText}>{s.userGuideText}</p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="/help" style={btnOutline}>
                  {s.readGuide}
                </a>
              </p>
            </article>
            <article style={card}>
              <h3 style={cardTitle}>{s.videoTitle}</h3>
              <p style={cardText}>{s.videoText}</p>
              <p style={{ margin: "0.9rem 0 0" }}>
                <a href="/student?demo=1" style={btnOutline}>
                  {s.studentView}
                </a>
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Contact CTA: Quantum AI (product maker) */}
      <section id="contact" style={section}>
        <div style={wrap}>
          <div
            style={{
              ...card,
              backgroundColor: colors.navy,
              borderColor: colors.navy,
              color: colors.onNavy,
              padding: "2rem",
            }}
          >
            <h2 style={{ ...h2, color: colors.onNavy }}>{s.contactTitle}</h2>
            <p style={{ color: colors.onNavy, maxWidth: 640, opacity: 0.85, margin: "0 0 1.25rem" }}>
              {s.contactLead}
            </p>
            <p style={{ margin: "0 0 1.25rem", color: colors.onNavy }}>{s.contactLine}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
              <a href="https://wa.me/923141976210" target="_blank" rel="noopener noreferrer" style={btnPrimary}>
                {s.whatsappCta}
              </a>
              <a href="/help" style={{ ...btnOutline, backgroundColor: "transparent", color: colors.onNavy, borderColor: colors.onNavy }}>
                {s.seeHow}
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer
        style={{
          borderTop: `1px solid ${colors.border}`,
          padding: "1.5rem 0 2.5rem",
          color: colors.textSecondary,
          fontSize: "0.9rem",
        }}
      >
        <div style={wrap}>
          <p style={{ margin: 0 }}>{s.footer}</p>
        </div>
      </footer>
    </main>
  );
}
