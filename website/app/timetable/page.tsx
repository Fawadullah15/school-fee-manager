"use client";
/** Class timetable — premium design (Phase 2): stat cards, white
 * rounded cards, pastel lesson chips, pill actions, phone-safe grid.
 * Same API and payloads as before. */
import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, Plus, Printer, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { currentPdfLang, fetchFromApi, getApiBaseUrl, getAuthToken } from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";

type Entry = { id: number; class_name: string; section: string; day_of_week: string; period_number: number; subject: string; teacher_name?: string; room?: string };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAYS_UR: Record<string, string> = {
  Monday: "پیر", Tuesday: "منگل", Wednesday: "بدھ",
  Thursday: "جمعرات", Friday: "جمعہ", Saturday: "ہفتہ",
};
const CHIPS = ["badge-info", "badge-success", "badge-warning", "badge-neutral"];

export default function TimetablePage() {
  const { t, language , tl, tlf } = useLanguage();
  const ur = language === "ur";
  const [entries, setEntries] = useState<Entry[]>([]);
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ class_name: "Grade 1", section: "A", day_of_week: "Monday", period_number: 1, subject: "", teacher_name: "", room: "" });

  const load = useCallback(async () => {
    try {
      setEntries(await fetchFromApi<Entry[]>(`/timetable?class_name=${encodeURIComponent(form.class_name)}&section=${form.section}`));
      setLoadError(false);
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, [form.class_name, form.section]);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    try {
      await fetchFromApi("/timetable", { method: "POST", body: JSON.stringify(form) });
      setMsg(tl("Lesson added.")); load();
    } catch (e) { setMsg(e instanceof Error ? e.message : tl("Something went wrong.")); }
  };
  const remove = async (id: number) => {
    await fetchFromApi(`/timetable/${id}`, { method: "DELETE" }); load();
  };
  const print = async () => {
    const res = await fetch(`${getApiBaseUrl()}/timetable/print?class_name=${encodeURIComponent(form.class_name)}&section=${form.section}&lang=${currentPdfLang()}`, {
      headers: { Authorization: `Bearer ${getAuthToken() || ""}` },
    });
    const w = window.open("", "_blank");
    if (w) { w.document.write(await res.text()); w.document.close(); }
  };

  const periods = Array.from(new Set(entries.map((e) => e.period_number))).sort((a, b) => a - b);
  const slot = (day: string, period: number) => entries.find((e) => e.day_of_week === day && e.period_number === period);
  const textField = (label: string, key: "class_name" | "section" | "subject" | "teacher_name" | "room") => (
    <label>
      <span className="field-label">{tl(String(label ?? ""))}</span>
      <input className="form-input" value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <AppShell>
      <div className="page-stack">
        <div style={{ display: "flex", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h1>{t("timetable")}</h1>
            <p>{ur
              ? "جماعت کا ٹائم ٹیبل۔ نظام ایک ہی پیریڈ میں جماعت یا استاد کی دوہری بکنگ روکتا ہے۔"
              : tl("Class timetable grid. The system stops double-booking a class or a teacher in the same period.")}</p>
          </div>
          <Button variant="outline" icon={<Printer size={16} />} onClick={print}>
            {t("printTimetable")}
          </Button>
        </div>

        <div className="stat-grid">
          <MetricCard title={t("lessonsWord")} value={String(entries.length)}
            icon={<CalendarDays size={20} />} iconBg="var(--pastel-blue-bg)" iconColor="var(--pastel-blue-text)"
            isLoading={loading} />
          <MetricCard title={t("classSection")} value={`${form.class_name} ${form.section}`}
            icon={<CalendarDays size={20} />} iconBg="var(--pastel-amber-bg)" iconColor="var(--pastel-amber-text)"
            isLoading={loading} />
        </div>

        {msg && <p role="status" className="badge badge-info" style={{ alignSelf: "flex-start", padding: "0.6rem 1rem" }}>{msg}</p>}
        {loadError && (
          <Card><CardBody>
            <p role="alert" style={{ color: "var(--color-error)" }}>{t("couldNotLoad")}</p>
            <Button variant="secondary" onClick={load} style={{ marginTop: 10 }}>{t("retry")}</Button>
          </CardBody></Card>
        )}

        <Card>
          <CardHeader title={t("addLesson")} />
          <CardBody>
            <div className="form-grid">
              {textField(t("classLabel"), "class_name")}
              {textField(t("section"), "section")}
              <label>
                <span className="field-label">{ur ? "دن" : tl("Day")}</span>
                <select className="form-select" value={form.day_of_week}
                  onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}>
                  {DAYS.map((d) => <option key={d} value={d}>{ur ? DAYS_UR[d] : d}</option>)}
                </select>
              </label>
              <label>
                <span className="field-label">{ur ? "پیریڈ" : tl("Period")}</span>
                <input className="form-input" type="number" min={1} max={12} value={form.period_number}
                  onChange={(e) => setForm({ ...form, period_number: Number(e.target.value) })} />
              </label>
              {textField(t("subject"), "subject")}
              {textField(ur ? "استاد" : tl("Teacher"), "teacher_name")}
              {textField(ur ? "کمرہ" : tl("Room"), "room")}
              <Button variant="primary" icon={<Plus size={16} />} onClick={add}>
                {t("addLesson")}
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`${form.class_name} · ${form.section}`}
            action={<span className="badge badge-neutral">{entries.length} {t("lessonsWord")}</span>} />
          <CardBody>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr>
                  <th>{ur ? "پیریڈ" : tl("Period")}</th>
                  {DAYS.map((d) => <th key={d}>{ur ? DAYS_UR[d] : d}</th>)}
                </tr></thead>
                <tbody>
                  {(periods.length ? periods : [1, 2, 3, 4, 5, 6, 7, 8]).map((period) => (
                    <tr key={period}>
                      <td style={{ textAlign: "center" }}><strong>{tl(String(period ?? ""))}</strong></td>
                      {DAYS.map((day, di) => {
                        const e = slot(day, period);
                        return (
                          <td key={day} style={{ textAlign: "center", minWidth: 120 }}>
                            {e ? (
                              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                                <span className={`badge ${CHIPS[(period + di) % CHIPS.length]}`}>{e.subject}</span>
                                {e.teacher_name && <small style={{ color: "var(--color-text-secondary)" }}>{e.teacher_name}{e.room ? ` · ${e.room}` : ""}</small>}
                                <button type="button" onClick={() => remove(e.id)}
                                  aria-label={tlf("Remove {0}", e.subject)}
                                  className="btn btn-ghost btn-sm" style={{ minHeight: 44 }}>
                                  <Trash2 size={14} /> {ur ? "ہٹائیں" : tl("Remove")}
                                </button>
                              </div>
                            ) : <span style={{ color: "var(--color-text-muted)" }}>—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!entries.length && !loading && !loadError && (
              <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>
            )}
          </CardBody>
        </Card>
      </div>
    </AppShell>
  );
}
