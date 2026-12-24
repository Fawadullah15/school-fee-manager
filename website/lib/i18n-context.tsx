"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Language = "en" | "ur";

const STORAGE_KEY = "sfm_language";

const en = {
  quickActions: "Quick Actions",
  dashboard: "Dashboard",
  students: "Students",
  siblings: "Siblings",
  feeGeneration: "Fee Generation",
  feeCollection: "Fee Collection",
  feeSubmission: "Fee Submission",
  payments: "Payments",
  paymentHistory: "Fee Submission History",
  dues: "Dues",
  outstandingDues: "Outstanding Dues",
  reports: "Reports",
  whatsapp: "WhatsApp",
  smsReminders: "SMS Reminders",
  expenses: "Expenses",
  transport: "Transport",
  payroll: "Staff Payroll",
  timetable: "Timetable",
  attendance: "Attendance",
  exams: "Exams & Results",
  settings: "Settings",
  logout: "Logout",
  signIn: "Staff Sign In",
  search: "Search",
  addStudent: "Add Student",
  collectFee: "Collect Fee",
  importStudents: "Import Students",
  mainNavigation: "Main Navigation",
  feeDashboard: "Fee Management Dashboard",
  studentManagement: "Student Management",
  feeSubmissionCollection: "Fee Submission & Collection",
  duesTracking: "Outstanding Dues & Arrears Tracking",
  systemSettings: "System Settings",
  refresh: "Refresh",
  language: "Language",
  switchToUrdu: "Switch to Urdu",
  switchToEnglish: "Switch to English",
  skipToContent: "Skip to main content",
} as const;

export type TranslationKey = keyof typeof en;

const ur: Record<TranslationKey, string> = {
  quickActions: "فوری اقدامات",
  dashboard: "ڈیش بورڈ",
  students: "طلبہ",
  siblings: "بہن بھائی",
  feeGeneration: "فیس کی تیاری",
  feeCollection: "فیس وصولی",
  feeSubmission: "فیس جمع کرانا",
  payments: "ادائیگیاں",
  paymentHistory: "فیس جمع کرانے کی تاریخ",
  dues: "بقایاجات",
  outstandingDues: "بقایا واجبات",
  reports: "رپورٹس",
  whatsapp: "واٹس ایپ",
  smsReminders: "ایس ایم ایس یاد دہانی",
  expenses: "اخراجات",
  transport: "ٹرانسپورٹ",
  payroll: "عملے کی تنخواہ",
  timetable: "ٹائم ٹیبل",
  attendance: "حاضری",
  exams: "امتحانات و نتائج",
  settings: "ترتیبات",
  logout: "لاگ آؤٹ",
  signIn: "عملہ لاگ ان",
  search: "تلاش کریں",
  addStudent: "طالب علم شامل کریں",
  collectFee: "فیس وصول کریں",
  importStudents: "طلبہ درآمد کریں",
  mainNavigation: "مرکزی نیویگیشن",
  feeDashboard: "فیس انتظام ڈیش بورڈ",
  studentManagement: "طلبہ کا انتظام",
  feeSubmissionCollection: "فیس جمع و وصولی",
  duesTracking: "بقایا واجبات و بقایاجات کی نگرانی",
  systemSettings: "نظام کی ترتیبات",
  refresh: "تازہ کریں",
  language: "زبان",
  switchToUrdu: "اردو میں تبدیل کریں",
  switchToEnglish: "انگریزی میں تبدیل کریں",
  skipToContent: "مرکزی مواد پر جائیں",
};

const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, ur };

interface LanguageContextType {
  language: Language;
  dir: "ltr" | "rtl";
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en");

  // Restore persisted choice after mount (static export: no SSR value).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "ur" || saved === "en") setLanguageState(saved);
    } catch {
      // storage unavailable; keep English
    }
  }, []);

  useEffect(() => {
    const dir = language === "ur" ? "rtl" : "ltr";
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // ignore
    }
  }, [language]);

  const setLanguage = useCallback((lang: Language) => setLanguageState(lang), []);
  const toggleLanguage = useCallback(
    () => setLanguageState((prev) => (prev === "ur" ? "en" : "ur")),
    []
  );
  const t = useCallback(
    (key: TranslationKey) => dictionaries[language][key] ?? en[key] ?? key,
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{ language, dir: language === "ur" ? "rtl" : "ltr", setLanguage, toggleLanguage, t }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within a LanguageProvider");
  return ctx;
}
