"use client";

/**
 * Welcome checklist shown only inside a self-service demo school.
 * Five first steps with links; tapping a step marks it done
 * (remembered on this device per demo school) and progress shows.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, Sparkles } from "lucide-react";
import { fetchFromApi } from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";

const ITEMS = [
  { key: "student", href: "/admissions",
    en: "Add a student", ur: "طالب علم شامل کریں",
    enSub: "Admission form with class and fee",
    urSub: "جماعت اور فیس کے ساتھ داخلہ فارم" },
  { key: "fees", href: "/fee-generation",
    en: "Generate monthly fees", ur: "ماہانہ فیس بنائیں",
    enSub: "Vouchers for a class or whole school",
    urSub: "ایک جماعت یا پورے اسکول کے واؤچر" },
  { key: "collect", href: "/fee-submission",
    en: "Collect a payment", ur: "فیس وصول کریں",
    enSub: "Receipt prints and dues update",
    urSub: "رسید چھپے گی اور بقایاجات تازہ ہوں گے" },
  { key: "attendance", href: "/attendance",
    en: "Mark attendance", ur: "حاضری لگائیں",
    enSub: "Present, absent and leave for today",
    urSub: "آج کے حاضر، غیر حاضر اور چھٹی" },
  { key: "parent", href: "/parent",
    en: "See the parent portal", ur: "والدین کا پورٹل دیکھیں",
    enSub: "Fees, homework and results for parents",
    urSub: "والدین کے لیے فیس، ہوم ورک اور نتائج" },
] as const;

export function DemoWelcomeChecklist() {
  const { language } = useLanguage();
  const ur = language === "ur";
  const [schoolKey, setSchoolKey] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);

  useEffect(() => {
    fetchFromApi<any>("/schools/current")
      .then((r) => {
        if (!r?.is_demo) return;
        const key = `sfm_demo_checklist_${r.slug || r.id}`;
        setSchoolKey(key);
        try {
          setDone(JSON.parse(window.localStorage.getItem(key) || "[]"));
        } catch { setDone([]); }
      })
      .catch(() => {});
  }, []);

  if (!schoolKey) return null;
  const doneCount = ITEMS.filter((i) => done.includes(i.key)).length;

  const mark = (key: string) => {
    const next = Array.from(new Set([...done, key]));
    setDone(next);
    try { window.localStorage.setItem(schoolKey, JSON.stringify(next)); }
    catch { /* storage unavailable */ }
  };

  return (
    <section className="card" aria-label={ur ? "ڈیمو خوش آمدید فہرست" : "Demo welcome checklist"}
      style={{ padding: "1.1rem 1.25rem", background: "linear-gradient(135deg,#FFF8EE,#FFF3D6)", border: "1px solid #FFE3A3" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
        <h2 style={{ fontSize: "1.05rem", display: "flex", alignItems: "center", gap: "0.5rem", margin: 0 }}>
          <Sparkles size={19} color="#B7791F" aria-hidden />
          {ur ? "اپنے ڈیمو اسکول میں خوش آمدید" : "Welcome to your demo school"}
        </h2>
        <span style={{ fontWeight: 800, color: "#5C4300" }}>
          {doneCount}/{ITEMS.length} {ur ? "مکمل" : "done"}
        </span>
      </div>
      <div role="progressbar" aria-valuenow={doneCount} aria-valuemin={0}
        aria-valuemax={ITEMS.length}
        style={{ height: 10, borderRadius: 999, background: "#FFFFFF", margin: "0.8rem 0 1rem", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${(doneCount / ITEMS.length) * 100}%`, background: "#0E7A5F", borderRadius: 999, transition: "width 200ms ease" }} />
      </div>
      <div style={{ display: "grid", gap: "0.6rem" }}>
        {ITEMS.map((item) => {
          const isDone = done.includes(item.key);
          return (
            <Link key={item.key} href={item.href} onClick={() => mark(item.key)}
              style={{ display: "flex", gap: "0.7rem", alignItems: "center", minHeight: 52, padding: "0.65rem 0.9rem", borderRadius: 14, background: "#FFFFFF", border: "1px solid rgba(23,32,43,0.08)", color: "#17202B", textDecoration: "none" }}>
              {isDone
                ? <CheckCircle2 size={22} color="#0E7A5F" aria-hidden style={{ flexShrink: 0 }} />
                : <Circle size={22} color="#98A2B3" aria-hidden style={{ flexShrink: 0 }} />}
              <span>
                <span style={{ display: "block", fontWeight: 800 }}>
                  {ur ? item.ur : item.en}
                </span>
                <span style={{ display: "block", fontSize: "0.85rem", color: "#46536A" }}>
                  {ur ? item.urSub : item.enSub}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      <p style={{ margin: "0.9rem 0 0", fontSize: "0.9rem", color: "#5C4300", lineHeight: 1.6 }}>
        {ur
          ? "نمونہ ڈیٹا پہلے سے شامل ہے۔ ہر صفحہ کھول کر دیکھیں، کچھ بھی تبدیل کریں، یہ صرف آپ کا ڈیمو ہے۔"
          : "Sample data is already added. Open every page and try anything, this demo is only yours."}
      </p>
    </section>
  );
}
