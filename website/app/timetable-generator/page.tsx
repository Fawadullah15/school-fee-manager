"use client";
/** Phase 7C: Auto timetable generator — clash-free proposal, then apply. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { generateTimetable, getGenerationRuns, applyGenerationRun } from "@/lib/phase7c-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SAMPLE = JSON.stringify([
  { class_name: "Grade 5", section: "A", subjects: [
    { subject: "Maths", teacher_name: "Ali", periods_per_week: 5 },
    { subject: "English", teacher_name: "Sara", periods_per_week: 5 },
    { subject: "Science", teacher_name: "Bilal", periods_per_week: 4, room: "Lab" }] },
  { class_name: "Grade 6", section: "A", subjects: [
    { subject: "Maths", teacher_name: "Ali", periods_per_week: 5 },
    { subject: "English", teacher_name: "Sara", periods_per_week: 4 }] },
], null, 1);

export default function TimetableGeneratorPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [classesJson, setClassesJson] = useState(SAMPLE);
  const [periods, setPeriods] = useState(6);
  const [days, setDays] = useState<string[]>(DAYS.slice(0, 5));
  const [maxTeacherDay, setMaxTeacherDay] = useState("");
  const [proposal, setProposal] = useState<any>(null);
  const [runs, setRuns] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const loadRuns = useCallback(async () => {
    try { setRuns(await getGenerationRuns()); } catch { /* not integrated yet */ }
  }, []);
  useEffect(() => { loadRuns(); }, [loadRuns]);

  const generate = async () => {
    let classes: any;
    try { classes = JSON.parse(classesJson); }
    catch { error(tl("Classes JSON is invalid")); return; }
    setBusy(true);
    try {
      const r = await generateTimetable({
        classes, days, periods_per_day: periods,
        constraints: maxTeacherDay
          ? { max_periods_per_day_per_teacher: Number(maxTeacherDay) } : {},
      });
      setProposal(r); loadRuns();
      success(r.complete ? tl("Clash-free timetable generated")
        : tlf("Generated with {0} unplaced period(s) — see below", r.unplaced_count));
    } catch (e: any) { error(e?.message || tl("Generation failed")); }
    setBusy(false);
  };

  const apply = async (id: number) => {
    setBusy(true);
    try {
      const r = await applyGenerationRun(id, true);
      success(tlf("Applied {0} periods to the timetable", r.applied_count)); loadRuns();
    } catch (e: any) { error(e?.message || tl("Apply failed")); }
    setBusy(false);
  };

  const byClass: Record<string, any[]> = {};
  (proposal?.entries || []).forEach((e: any) => {
    const k = `${e.class_name} ${e.section}`;
    (byClass[k] = byClass[k] || []).push(e);
  });

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Auto Timetable Generator")}</h1>
        <p className="text-sm text-gray-600">{tl("Enter classes, subjects, teachers and periods per week. The generator never double-books a class, teacher or room; anything it cannot place is reported instead of creating a clash.")}</p>
        <section className="border rounded p-4 bg-white space-y-3">
          <label className="block text-sm font-medium">{tl("Classes & subjects (JSON)")} <textarea className={`${inputCls} font-mono text-xs`} rows={12}
              value={classesJson} onChange={(e) => setClassesJson(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-4 items-end">
            <label className="text-sm">{tl("Periods per day")} <input type="number" min={1} max={12} className={inputCls} value={periods}
                onChange={(e) => setPeriods(Number(e.target.value))} /></label>
            <label className="text-sm">{tl("Max periods/day per teacher (optional)")} <input type="number" min={1} className={inputCls} value={maxTeacherDay}
                onChange={(e) => setMaxTeacherDay(e.target.value)} /></label>
            <div className="flex gap-2 flex-wrap">
              {DAYS.map((d) => (
                <label key={d} className="text-sm flex items-center gap-1 min-h-[44px]">
                  <input type="checkbox" checked={days.includes(d)} onChange={(e) =>
                    setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />
                  {d.slice(0, 3)}</label>))}
            </div>
          </div>
          <Button onClick={generate} disabled={busy} className="min-h-[48px]">
            {tl("Generate clash-free timetable")}</Button>
        </section>

        {proposal && (
          <section className="border rounded p-4 bg-white space-y-3">
            <h2 className="font-semibold">{tl("Proposal —")}{' '}{proposal.placed_count}{' '}{tl("placed,")}{" "}{proposal.unplaced_count}{' '}{tl("unplaced, clash-free:")}{' '}{String(proposal.clash_free)}</h2>
            {proposal.unplaced?.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded p-3 text-sm">
                <strong>{tl("Could not place:")}</strong>
                {proposal.unplaced.map((u: any, i: number) => (
                  <div key={i}>{u.class_name} {u.section} · {u.subject} ({u.teacher_name || tl("no teacher")})
                    — {u.periods_unplaced}{' '}{tl("period(s). Add periods/days or another teacher.")}</div>))}
              </div>)}
            {Object.entries(byClass).map(([cls, entries]) => (
              <div key={cls} className="overflow-x-auto">
                <h3 className="font-medium mt-2">{cls}</h3>
                <table className="text-sm border-collapse">
                  <thead><tr><th className="border px-2 py-1 text-left">{tl("Day")}</th>
                    {Array.from({ length: periods }, (_, i) => (
                      <th key={i} className="border px-2 py-1">{tl("P")}{i + 1}</th>))}</tr></thead>
                  <tbody>{days.map((d) => (
                    <tr key={d}><td className="border px-2 py-1 font-medium">{tl(String(d ?? ""))}</td>
                      {Array.from({ length: periods }, (_, i) => {
                        const e = entries.find((x: any) => x.day_of_week === d && x.period_number === i + 1);
                        return <td key={i} className="border px-2 py-1">
                          {e ? `${e.subject}${e.teacher_name ? ` (${e.teacher_name})` : ""}` : "—"}</td>;
                      })}</tr>))}</tbody>
                </table>
              </div>))}
            <Button onClick={() => apply(proposal.id)} disabled={busy} className="min-h-[48px]">
              {tl("Apply to timetable (replaces these classes)")}</Button>
          </section>)}

        {runs.length > 0 && (
          <section className="border rounded p-4 bg-white">
            <h2 className="font-semibold mb-2">{tl("Previous proposals")}</h2>
            {runs.map((r) => (
              <div key={r.id} className="flex flex-wrap gap-3 items-center py-1 text-sm">
                <span>#{r.id} {r.name || ""} — {tl(String(r.status ?? ""))}, {r.entries?.length || 0}  {tl("periods")}</span>
                <Button onClick={() => setProposal({ ...r, placed_count: r.entries.length,
                  unplaced_count: (r.unplaced || []).reduce((a: number, u: any) => a + u.periods_unplaced, 0),
                  clash_free: true })}>{tl("View")}</Button>
                <Button onClick={() => apply(r.id)} disabled={busy}>{tl("Apply")}</Button>
              </div>))}
          </section>)}
      </div>
    </AppShell>
  );
}
