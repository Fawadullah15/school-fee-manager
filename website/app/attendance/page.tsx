"use client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getAvailableClasses, getAttendanceDay, markAttendance,
  getAttendanceMonthly, getAbsentList,
} from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";

const STATUSES = ["Present", "Absent", "Leave"] as const;
type Status = (typeof STATUSES)[number];
const STATUS_STYLE: Record<Status, React.CSSProperties> = {
  Present: { background: "#047857", borderColor: "#047857", color: "#fff" },
  Absent: { background: "#be123c", borderColor: "#be123c", color: "#fff" },
  Leave: { background: "#b45309", borderColor: "#b45309", color: "#fff" },
};

export default function AttendancePage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [date, setDate] = useState(today);
  const [students, setStudents] = useState<any[]>([]);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [counts, setCounts] = useState<any>(null);
  const [monthly, setMonthly] = useState<any>(null);
  const [absent, setAbsent] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setClassName(c[0]);
    }).catch(() => error(tl("Could not load classes")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!className) return;
    try {
      const day = await getAttendanceDay(className, date);
      setStudents(day.students || []);
      setCounts(day.counts);
      const m: Record<number, string> = {};
      (day.students || []).forEach((s: any) => { if (s.status) m[s.id] = s.status; });
      setMarks(m);
      setMonthly(await getAttendanceMonthly(className, date.slice(0, 7)));
      const ab = await getAbsentList(date, className);
      setAbsent(ab.students || []);
    } catch { error(tl("Could not load attendance")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [className, date]);

  useEffect(() => { load(); }, [load]);

  const liveCounts = {
    Present: students.filter((s) => marks[s.id] === "Present").length,
    Absent: students.filter((s) => marks[s.id] === "Absent").length,
    Leave: students.filter((s) => marks[s.id] === "Leave").length,
    Unmarked: students.filter((s) => !marks[s.id]).length,
  };

  const save = async () => {
    if (liveCounts.Unmarked > 0) {
      error(tlf("Mark all students first — {0} still unmarked. Use “Mark all Present” if everyone is present.", liveCounts.Unmarked));
      return;
    }
    setBusy(true);
    try {
      const entries = students.map((s) => ({
        student_id: s.id, status: marks[s.id],
      }));
      const res = await markAttendance({
        class_name: className, attendance_date: date, entries,
      });
      setCounts(res.counts);
      success(tlf("Attendance saved for {0} students", res.saved));
      await load();
    } catch (e: any) {
      error(e?.message || tl("Could not save attendance"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Daily Attendance")}</h1>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">{tl("Class")} <select className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
              value={className} onChange={(e) => setClassName(e.target.value)}>
              {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
            </select>
          </label>
          <label className="text-sm">{tl("Date")} <input type="date" className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
              value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button variant="secondary" disabled={busy || !students.length}
            onClick={() => setMarks(Object.fromEntries(
              students.map((s) => [s.id, "Present"])))}>
            {tl("Mark all Present")} </Button>
          <Button onClick={save} isLoading={busy}
            disabled={busy || !students.length || liveCounts.Unmarked > 0}>
            {busy ? tl("Saving…") : tl("Save Attendance")}
          </Button>
          <span className="text-sm" aria-live="polite">
            {tl("Present")} {liveCounts.Present}  {tl("· Absent")} {liveCounts.Absent}  {tl("· Leave")} {liveCounts.Leave} · {tl("Unmarked")} {liveCounts.Unmarked}
          </span>
        </div>

        <div className="overflow-x-auto border rounded">
          <table className="w-full text-sm" style={{ minWidth: 0 }}>
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Student")}</th><th className="p-3">{tl("ID")}</th>
              <th className="p-3">{tl("Status")}</th>
            </tr></thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id} className="border-b">
                  <td className="p-3">{s.full_name}</td>
                  <td className="p-3">{s.student_id}</td>
                  <td className="p-3">
                    <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
                      {STATUSES.map((st) => {
                        const selected = marks[s.id] === st;
                        return (
                          <button key={st} type="button" aria-pressed={selected}
                            data-status={st} data-selected={selected || undefined}
                            onClick={() => setMarks((prev) => ({ ...prev, [s.id]: st }))}
                            className="px-3 py-2 rounded border min-h-[44px]"
                            style={{ paddingInline: "0.65rem", ...(selected ? STATUS_STYLE[st] : {}) }}>
                            {selected ? "✓ " : ""}{tl(String(st ?? ""))}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
              {!students.length && (
                <tr><td className="p-3" colSpan={3}>{tl("No active students in this class.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {absent.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold mb-2">
              {tl("Absent today — WhatsApp follow-up")} </h2>
            <ul className="space-y-2">
              {absent.map((s) => (
                <li key={s.id} className="flex flex-wrap gap-3 items-center">
                  <span>{s.full_name} ({s.student_id})</span>
                  {s.whatsapp_link ? (
                    <a className="text-green-700 underline" target="_blank"
                       rel="noreferrer" href={s.whatsapp_link}>
                      {tl("Send WhatsApp message")} </a>
                  ) : <span className="text-sm">{tl("No valid guardian number")}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {monthly && (
          <section>
            <h2 className="text-lg font-semibold mb-2">{tl("Monthly summary —")}{' '}{tl(String(monthly.month ?? ""))} ({monthly.school_days}{' '}{tl("school days)")}</h2>
            <div className="overflow-x-auto border rounded">
              <table className="w-full text-sm">
                <thead><tr className="text-left border-b">
                  <th className="p-3">{tl("Student")}</th><th className="p-3">{tl("Present")}</th>
                  <th className="p-3">{tl("Absent")}</th><th className="p-3">{tl("Leave")}</th>
                  <th className="p-3">{tl("Attendance %")}</th>
                </tr></thead>
                <tbody>
                  {(monthly.students || []).map((s: any) => (
                    <tr key={s.id} className="border-b">
                      <td className="p-3">{s.full_name}</td>
                      <td className="p-3">{s.present}</td>
                      <td className="p-3">{s.absent}</td>
                      <td className="p-3">{s.leave}</td>
                      <td className="p-3">
                        {s.attendance_percentage == null
                          ? "—" : `${s.attendance_percentage}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
