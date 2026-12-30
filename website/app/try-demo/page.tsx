"use client";

/**
 * /try-demo — self-service demo registration (2026-12-29).
 * A new visitor registers with name, email, school name, optional
 * phone and a PIN they choose; the backend creates their own
 * isolated demo school with labelled sample data and signs them
 * straight into the dashboard. Email is the sign-in username.
 * 14-day demo; no approval wait; no access to any other school.
 */
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Languages, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { registerDemo } from "@/lib/api";
import { LOGO_Q_DATA_URI } from "@/lib/logo-q";
import { ROUTES } from "@/lib/routes";

const STR = {
  en: {
    toggle: "Urdu",
    title: "Try the demo free for 14 days",
    sub: "Register your school and start using the demo right away. Your demo school is private, with sample students and fees so you can explore everything.",
    name: "Your name",
    email: "Email (this is your sign-in username)",
    school: "School name",
    phone: "Phone / WhatsApp (optional)",
    pin: "Choose a PIN (6 to 12 digits)",
    confirm: "Type the PIN again",
    submit: "Create my demo and open it",
    creating: "Creating your demo school…",
    haveAccount: "Already registered? Sign in",
    back: "Back",
    note: "No payment and no approval wait. After 14 days the demo ends; message Quantum AI on WhatsApp to continue with your real school account.",
    errName: "Please enter your name.",
    errEmail: "Please enter a valid email address.",
    errSchool: "Please enter your school name.",
    errPhone: "Please enter a valid phone number, or leave it empty.",
    errPin: "Choose a PIN of 6 to 12 digits.",
    errConfirm: "The two PINs do not match.",
    errGeneric: "Registration could not be completed. Please check your details and try again.",
    errDuplicate: "This email is already registered. Please sign in with your email and PIN, or use a different email.",
    benefits: ["14 days free, no card needed", "Your own private demo school, nobody else can see it", "Sample students, fees, attendance and exams already added", "English and Urdu, works on phone and computer"],
    emailHelp: "You will sign in with this email and your PIN.",
    pinHelp: "Choose 6 to 12 digits you will remember. Do not share it.",
    steps: "1. Register  ·  2. Your demo opens  ·  3. Explore everything",
  },
  ur: {
    toggle: "English",
    title: "14 دن مفت ڈیمو آزمائیں",
    sub: "اپنا اسکول درج کریں اور فوراً ڈیمو استعمال شروع کریں۔ آپ کا ڈیمو اسکول نجی ہوگا، نمونہ طلبہ اور فیس کے ساتھ تاکہ آپ سب کچھ دیکھ سکیں۔",
    name: "آپ کا نام",
    email: "ای میل (یہی آپ کا لاگ ان صارف نام ہے)",
    school: "اسکول کا نام",
    phone: "فون / واٹس ایپ (اختیاری)",
    pin: "پن منتخب کریں (6 سے 12 ہندسے)",
    confirm: "پن دوبارہ لکھیں",
    submit: "میرا ڈیمو بنائیں اور کھولیں",
    creating: "آپ کا ڈیمو اسکول بن رہا ہے…",
    haveAccount: "پہلے سے درج ہیں؟ لاگ ان کریں",
    back: "واپس",
    note: "کوئی ادائیگی نہیں اور منظوری کا انتظار نہیں۔ 14 دن بعد ڈیمو ختم ہو جائے گا؛ اپنے اصل اسکول اکاؤنٹ کے لیے Quantum AI کو واٹس ایپ پر پیغام بھیجیں۔",
    errName: "براہ کرم اپنا نام لکھیں۔",
    errEmail: "براہ کرم درست ای میل لکھیں۔",
    errSchool: "براہ کرم اپنے اسکول کا نام لکھیں۔",
    errPhone: "براہ کرم درست فون نمبر لکھیں، یا خالی چھوڑ دیں۔",
    errPin: "6 سے 12 ہندسوں کا پن منتخب کریں۔",
    errConfirm: "دونوں پن ایک جیسے نہیں ہیں۔",
    errGeneric: "اندراج مکمل نہیں ہو سکا۔ براہ کرم تفصیلات جانچ کر دوبارہ کوشش کریں۔",
    errDuplicate: "یہ ای میل پہلے سے درج ہے۔ براہ کرم اپنی ای میل اور پن سے لاگ ان کریں، یا دوسری ای میل استعمال کریں۔",
    benefits: ["14 دن مفت، کارڈ کی ضرورت نہیں", "آپ کا اپنا نجی ڈیمو اسکول، کوئی اور نہیں دیکھ سکتا", "نمونہ طلبہ، فیس، حاضری اور امتحانات پہلے سے شامل", "انگریزی اور اردو، فون اور کمپیوٹر دونوں پر"],
    emailHelp: "آپ اسی ای میل اور اپنے پن سے لاگ ان کریں گے۔",
    pinHelp: "6 سے 12 ہندسے منتخب کریں جو یاد رہیں۔ کسی کو نہ بتائیں۔",
    steps: "1۔ اندراج کریں  ·  2۔ ڈیمو کھل جائے گا  ·  3۔ سب کچھ دیکھیں",
  },
} as const;

const inputStyle: React.CSSProperties = {
  width: "100%", minHeight: 52, padding: "0.8rem 1rem", borderRadius: 14,
  border: "2px solid #E7DCC8", background: "#FFFFFF", color: "#17202B",
  fontSize: "1rem", boxSizing: "border-box", font: "inherit",
};
const labelStyle: React.CSSProperties = {
  display: "block", fontWeight: 700, marginBottom: "0.4rem", color: "#17202B",
};

export default function TryDemoPage() {
  const router = useRouter();
  const { language, toggleLanguage } = useLanguage();
  const s = STR[language === "ur" ? "ur" : "en"];
  const [form, setForm] = useState({
    name: "", email: "", school_name: "", phone: "",
    pin: "", confirm_pin: "", website: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.name.trim().length < 2) return setError(s.errName);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(form.email.trim()))
      return setError(s.errEmail);
    if (form.school_name.trim().length < 2) return setError(s.errSchool);
    if (form.phone.trim() && !/^[+0-9][0-9\s-]{6,19}$/.test(form.phone.trim()))
      return setError(s.errPhone);
    if (!/^\d{6,12}$/.test(form.pin)) return setError(s.errPin);
    if (form.pin !== form.confirm_pin) return setError(s.errConfirm);
    setBusy(true);
    try {
      await registerDemo({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        school_name: form.school_name.trim(),
        phone: form.phone.trim() || undefined,
        pin: form.pin,
        confirm_pin: form.confirm_pin,
        website: form.website || undefined,
      });
      // Full reload so auth context picks up the new demo session.
      window.location.replace(ROUTES.dashboard);
    } catch (err: any) {
      const msg = String(err?.message || "");
      setError(/already registered/i.test(msg) ? s.errDuplicate
        : language === "ur" ? s.errGeneric
        : msg || s.errGeneric);
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100dvh", background: "#FFF8EE", padding: "1.25rem 1rem 2.5rem", boxSizing: "border-box" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <Link href={ROUTES.landing} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0.5rem 1rem", borderRadius: 999, border: "2px solid #E7DCC8", background: "#FFFFFF", color: "#17202B", fontWeight: 700, textDecoration: "none" }}>
            {s.back}
          </Link>
          <button type="button" onClick={toggleLanguage} aria-label={s.toggle}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0.5rem 1rem", borderRadius: 999, border: "2px solid #17202B", background: "#FFFFFF", color: "#17202B", fontWeight: 700, cursor: "pointer", font: "inherit" }}>
            <Languages size={17} /> {s.toggle}
          </button>
        </div>

        <div style={{ background: "#FFFFFF", borderRadius: 28, padding: "clamp(1.5rem,5vw,2.5rem)", marginTop: "1.5rem", boxShadow: "0 20px 44px rgba(23,32,43,0.10)", border: "1px solid rgba(23,32,43,0.06)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_Q_DATA_URI} alt="" width={72} height={72}
            style={{ width: 72, height: 72, borderRadius: 18, objectFit: "cover", display: "block", marginBottom: "1rem" }} />
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "clamp(1.6rem,5vw,2.1rem)", fontWeight: 850, letterSpacing: "-0.02em", color: "#17202B" }}>{s.title}</h1>
          <p style={{ margin: "0 0 1rem", color: "#46536A", lineHeight: 1.65 }}>{s.sub}</p>
          <ul style={{ listStyle: "none", margin: "0 0 1rem", padding: 0, display: "grid", gap: "0.55rem" }}>
            {s.benefits.map((b) => (
              <li key={b} style={{ display: "flex", gap: "0.55rem", alignItems: "flex-start", color: "#17202B", fontWeight: 650, lineHeight: 1.5 }}>
                <CheckCircle2 size={20} color="#0E7A5F" aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
          <p style={{ margin: "0 0 1.5rem", background: "#FFF3D6", borderRadius: 12, padding: "0.7rem 0.9rem", fontWeight: 750, color: "#5C4300", textAlign: "center" }}>{s.steps}</p>

          <form onSubmit={onSubmit} noValidate>
            <div style={{ display: "grid", gap: "1rem" }}>
              <div>
                <label htmlFor="demo-name" style={labelStyle}>{s.name}</label>
                <input id="demo-name" style={inputStyle} value={form.name} onChange={set("name")} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="demo-email" style={labelStyle}>{s.email}</label>
                <input id="demo-email" style={inputStyle} type="email" dir="ltr" value={form.email} onChange={set("email")} autoComplete="email" placeholder="you@school.edu.pk" aria-describedby="demo-email-help" />
                <p id="demo-email-help" style={{ margin: "0.35rem 0 0", fontSize: "0.85rem", color: "#46536A" }}>{s.emailHelp}</p>
              </div>
              <div>
                <label htmlFor="demo-school" style={labelStyle}>{s.school}</label>
                <input id="demo-school" style={inputStyle} value={form.school_name} onChange={set("school_name")} autoComplete="organization" />
              </div>
              <div>
                <label htmlFor="demo-phone" style={labelStyle}>{s.phone}</label>
                <input id="demo-phone" style={inputStyle} type="tel" dir="ltr" value={form.phone} onChange={set("phone")} autoComplete="tel" placeholder="03xx xxxxxxx" />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: "1rem" }}>
                <div>
                  <label htmlFor="demo-pin" style={labelStyle}>{s.pin}</label>
                  <input id="demo-pin" style={inputStyle} type="password" inputMode="numeric" dir="ltr" value={form.pin} onChange={set("pin")} autoComplete="new-password" />
                </div>
                <div>
                  <label htmlFor="demo-confirm" style={labelStyle}>{s.confirm}</label>
                  <input id="demo-confirm" style={inputStyle} type="password" inputMode="numeric" dir="ltr" value={form.confirm_pin} onChange={set("confirm_pin")} autoComplete="new-password" />
                </div>
              </div>
              <p style={{ margin: "-0.4rem 0 0", fontSize: "0.85rem", color: "#46536A" }}>{s.pinHelp}</p>
              {/* Honeypot: hidden from people, catches simple bots. */}
              <input type="text" name="website" value={form.website} onChange={set("website")}
                tabIndex={-1} autoComplete="off" aria-hidden="true"
                style={{ position: "fixed", insetInlineStart: 0, top: 0, width: 1, height: 1, opacity: 0, pointerEvents: "none" }} />
              {error && (
                <div role="alert" style={{ background: "#FDE7E4", color: "#8A1C1C", borderRadius: 14, padding: "0.85rem 1rem", fontWeight: 650, lineHeight: 1.55 }}>
                  {error}
                </div>
              )}
              <button type="submit" disabled={busy}
                style={{ minHeight: 56, borderRadius: 999, border: "none", background: "#17202B", color: "#FFFFFF", fontWeight: 800, fontSize: "1.05rem", cursor: busy ? "wait" : "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "0.5rem", font: "inherit", opacity: busy ? 0.75 : 1 }}>
                {busy && <Loader2 size={19} aria-hidden className="spin-animate" />}
                {busy ? s.creating : s.submit}
                {!busy && <ArrowRight size={19} aria-hidden className="rtl-flip" />}
              </button>
            </div>
          </form>

          <p style={{ margin: "1.25rem 0 0", color: "#46536A", lineHeight: 1.65, fontSize: "0.95rem" }}>{s.note}</p>
          <p style={{ margin: "0.75rem 0 0" }}>
            <Link href={ROUTES.adminLogin} style={{ fontWeight: 800, color: "#17202B", minHeight: 44, display: "inline-flex", alignItems: "center" }}>
              {s.haveAccount}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
