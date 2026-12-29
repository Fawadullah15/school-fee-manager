"use client";

/**
 * Phase 6B: Exam Reports.
 * Seat plan generation (rooms/rows), exam attendance per
 * term/subject/date, tabulation sheet and merit list computed from the
 * marks entered on the Exams page.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getAvailableClasses, getExamSubjects, getExamTerms } from "@/lib/api";
import {
  createSeatPlan, deleteSeatPlan, getExamAttendance, getMeritList,
  getSeatPlans, getTabulation, markExamAttendance,
} from "@/lib/phase6b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px]";
const TABS = [
  { key: "seat", label: "Seat Plan" },
  { key: "attendance", label: "Exam Attendance" },
  { key: "tabulation", label: "Tabulation Sheet" },
  { key: "merit", label: "Merit List" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default function ExamReportsPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [tab, setTab] = useState<TabKey>("seat");
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const [terms, setTerms] = useState<any[]>([]);
  const [termId, setTermId] = useState<number | null>(null);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  // Seat plan
  const [roomsText, setRoomsText] = useState("Room 1, 5, 6\nRoom 2, 5, 6");
  const [seatDate, setSeatDate] = useState(today);
  const [plan, setPlan] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);

  // Exam attendance
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [examDate, setExamDate] = useState(today);
  const [roster, setRoster] = useState<any[]>([]);
  const [examCounts, setExamCounts] = useState<any>({});
  const [statusById, setStatusById] = useState<Record<number, string>>({});

  // Tabulation / merit
  const [sheet, setSheet] = useState<any>(null);
  const [merit, setMerit] = useState<any>(null);
  const [meritLimit, setMeritLimit] = useState(10);
  const [passOnly, setPassOnly] = useState(false);

  useEffect(() => {
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setClassName(c[0]);
    }).catch(() => error(tl("Could not load classes")));
    getExamTerms().then((t) => {
      setTerms(t);
      if (t.length) setTermId(t[0].id);
    }).catch(() => error(tl("Could not load exam terms")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (termId == null || !className) { setSubjects([]); return; }
    getExamSubjects(termId, className).then((s) => {
      setSubjects(s);
      setSubjectId(s.length ? s[0].id : null);
    }).catch(() => setSubjects([]));
  }, [termId, className]);

  const loadPlans = useCallback(async () => {
    try {
      setPlans(await getSeatPlans(
        className ? { class_name: className } : undefined));
    } catch { /* list is optional */ }
  }, [className]);

  useEffect(() => { loadPlans(); }, [loadPlans]);

  const generatePlan = async () => {
    const rooms = roomsText.split("\n").map((line) => line.trim())
      .filter(Boolean).map((line) => {
        const [name, rows, seats] = line.split(",").map((p) => p.trim());
        return {
          name, rows: parseInt(rows, 10), seats_per_row: parseInt(seats, 10),
        };
      });
    if (!rooms.length || rooms.some(
      (r) => !r.name || !(r.rows > 0) || !(r.seats_per_row > 0))) {
      error(tl("Rooms format: one room per line — Room name, rows, seats per row"));
      return;
    }
    setBusy(true);
    try {
      const created = await createSeatPlan({
        exam_term_id: termId,
        class_name: className,
        section: section.trim() || null,
        exam_date: seatDate || null,
        rooms,
      });
      setPlan(created);
      success(tlf("Seat plan ready for {0} student(s)", created.total_students));
      loadPlans();
    } catch (err: any) {
      error(err?.message || tl("Could not generate seat plan"));
    }
    setBusy(false);
  };

  const removePlan = async (id: number) => {
    if (!window.confirm(tl("Delete this seat plan?"))) return;
    try {
      await deleteSeatPlan(id);
      if (plan?.id === id) setPlan(null);
      loadPlans();
      success(tl("Seat plan deleted"));
    } catch { error(tl("Could not delete seat plan")); }
  };

  const loadExamRoster = async () => {
    if (termId == null || subjectId == null) {
      error(tl("Choose an exam term and subject first (Exams page)"));
      return;
    }
    setBusy(true);
    try {
      const data = await getExamAttendance({
        exam_term_id: termId, exam_subject_id: subjectId,
        exam_date: examDate, class_name: className,
        section: section.trim() || undefined,
      });
      setRoster(data.students || []);
      setExamCounts(data.counts || {});
      const next: Record<number, string> = {};
      (data.students || []).forEach((s: any) => {
        next[s.id] = s.status || tl("Present");
      });
      setStatusById(next);
    } catch (err: any) {
      error(err?.message || tl("Could not load exam attendance"));
    }
    setBusy(false);
  };

  const saveExamAttendance = async () => {
    if (termId == null || subjectId == null || !roster.length) return;
    setBusy(true);
    try {
      const data = await markExamAttendance({
        exam_term_id: termId, exam_subject_id: subjectId,
        class_name: className, section: section.trim() || null,
        exam_date: examDate,
        entries: roster.map((s) => ({
          student_id: s.id, status: statusById[s.id] || tl("Present"),
        })),
      });
      setExamCounts(data.counts || {});
      success(tl("Exam attendance saved"));
    } catch (err: any) {
      error(err?.message || tl("Could not save exam attendance"));
    }
    setBusy(false);
  };

  const loadSheet = async () => {
    if (termId == null) { error(tl("Choose an exam term first")); return; }
    setBusy(true);
    try {
      setSheet(await getTabulation(
        termId, className, section.trim() || undefined));
    } catch (err: any) {
      error(err?.message || tl("Could not load tabulation sheet"));
    }
    setBusy(false);
  };

  const loadMerit = async () => {
    if (termId == null) { error(tl("Choose an exam term first")); return; }
    setBusy(true);
    try {
      setMerit(await getMeritList(
        termId, className, section.trim() || undefined,
        meritLimit, passOnly));
    } catch (err: any) {
      error(err?.message || tl("Could not load merit list"));
    }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div className="print:hidden">
          <h1 className="text-2xl font-bold">{tl("Exam Reports")}</h1>
          <p className="text-sm text-gray-500">{tl("Seat plans, exam attendance, tabulation sheet and merit list from the marks entered on the Exams page.")}</p>
        </div>

        <div className="flex flex-wrap gap-3 items-end print:hidden">
          <label className="text-sm">{tl("Exam term")} <select className={inputCls} value={termId ?? ""}
              onChange={(e) => setTermId(
                e.target.value ? Number(e.target.value) : null)}>
              {!terms.length && <option value="">{tl("No terms yet")}</option>}
              {terms.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">{tl("Class")} <select className={inputCls} value={className}
              onChange={(e) => setClassName(e.target.value)}>
              {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
              {!classes.length && <option value="">{tl("Loading…")}</option>}
            </select>
          </label>
          <label className="text-sm">{tl("Section (optional)")} <input className={inputCls} value={section}
              placeholder={tl("Blank = all")}
              onChange={(e) => setSection(e.target.value)} />
          </label>
        </div>

        <div className="flex flex-wrap gap-1 print:hidden" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab"
              aria-selected={tab === t.key}
              className={
                "px-4 py-2 border rounded min-h-[44px] " +
                (tab === t.key
                  ? "bg-blue-700 text-white border-blue-700" : "bg-white")
              }
              onClick={() => setTab(t.key)}>
              {tl(t.label)}
            </button>
          ))}
        </div>

        {tab === "seat" && (
          <section className="space-y-4">
            <div className="border rounded p-4 space-y-3 bg-white print:hidden">
              <label className="text-sm block">
                {tl("Rooms — one per line: Room name, rows, seats per row")} <textarea className={`${inputCls} w-full`} rows={3}
                  value={roomsText}
                  onChange={(e) => setRoomsText(e.target.value)} />
              </label>
              <div className="flex flex-wrap gap-3 items-end">
                <label className="text-sm">{tl("Exam date")} <input type="date" className={inputCls} value={seatDate}
                    onChange={(e) => setSeatDate(e.target.value)} />
                </label>
                <Button onClick={generatePlan} disabled={busy || !className}>
                  {tl("Generate seat plan")} </Button>
                {plan && (
                  <Button variant="outline" onClick={() => window.print()}>
                    {tl("Print plan")} </Button>
                )}
              </div>
              {!!plans.length && (
                <div className="text-sm space-y-1">
                  <div className="font-semibold">{tl("Saved plans")}</div>
                  {plans.map((p) => (
                    <div key={p.id}
                      className="flex flex-wrap gap-2 items-center border rounded px-3 py-2">
                      <span>
                        {p.class_name}{p.section ? ` ${p.section}` : ""} ·{" "}
                        {p.exam_date || tl("no date")} · {p.total_students}{" "}{tl("students /")}{' '}{p.total_capacity}  {tl("seats")} </span>
                      <button type="button"
                        className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                        onClick={() => removePlan(p.id)}>
                        {tl("Delete")} </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {plan && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">{tl("Seat plan —")}{' '}{plan.class_name}
                  {plan.section ? ` ${plan.section}` : ""}
                  {plan.exam_date ? ` · ${plan.exam_date}` : ""} (
                  {plan.total_students}{' '}{tl("students)")}</h2>
                {(plan.rooms || []).map((room: any) => (
                  <div key={room.room_name}
                    className="border rounded bg-white overflow-x-auto break-inside-avoid">
                    <h3 className="font-semibold p-3 border-b">
                      {room.room_name} ({room.students.length})
                    </h3>
                    <table className="w-full text-sm">
                      <thead><tr className="text-left border-b">
                        <th className="p-3">{tl("Seat")}</th>
                        <th className="p-3">{tl("Student")}</th>
                        <th className="p-3">{tl("Admission no.")}</th>
                      </tr></thead>
                      <tbody>
                        {room.students.map((s: any) => (
                          <tr key={s.student_id} className="border-b">
                            <td className="p-3 whitespace-nowrap">
                              {tl("Row")} {s.row_number}{tl(", Seat")}{' '}{s.seat_number}
                            </td>
                            <td className="p-3">{s.full_name}</td>
                            <td className="p-3">{s.student_code}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "attendance" && (
          <section className="space-y-4">
            <div className="flex flex-wrap gap-3 items-end">
              <label className="text-sm">{tl("Subject")} <select className={inputCls} value={subjectId ?? ""}
                  onChange={(e) => setSubjectId(
                    e.target.value ? Number(e.target.value) : null)}>
                  {!subjects.length && (
                    <option value="">{tl("No subjects for this class/term")}</option>
                  )}
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">{tl("Exam date")} <input type="date" className={inputCls} value={examDate}
                  onChange={(e) => setExamDate(e.target.value)} />
              </label>
              <Button variant="outline" onClick={loadExamRoster}
                disabled={busy}>
                {tl("Load roster")} </Button>
              {!!roster.length && (
                <Button onClick={saveExamAttendance} disabled={busy}>
                  {tl("Save exam attendance")} </Button>
              )}
              <span className="text-sm text-gray-600">
                {tl("Present")} {examCounts.Present || 0}  {tl("· Absent")} {examCounts.Absent || 0}{' '}{tl("· Unmarked")}{' '}{examCounts.Unmarked || 0}
              </span>
            </div>
            <div className="overflow-x-auto border rounded bg-white">
              <table className="w-full text-sm">
                <thead><tr className="text-left border-b">
                  <th className="p-3">{tl("Student")}</th>
                  <th className="p-3">{tl("Admission no.")}</th>
                  <th className="p-3">{tl("Status")}</th>
                </tr></thead>
                <tbody>
                  {roster.map((student) => (
                    <tr key={student.id} className="border-b">
                      <td className="p-3 font-medium">{student.full_name}</td>
                      <td className="p-3">{student.student_id}</td>
                      <td className="p-3">
                        <div className="flex gap-1">
                          {["Present", "Absent"].map((status) => (
                            <button key={status} type="button"
                              className={
                                "px-3 py-2 border rounded min-h-[44px] " +
                                (statusById[student.id] === status
                                  ? "bg-blue-700 text-white border-blue-700"
                                  : "bg-white")
                              }
                              onClick={() => setStatusById({
                                ...statusById, [student.id]: status,
                              })}>
                              {tl(String(status ?? ""))}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!roster.length && (
                    <tr><td className="p-4" colSpan={3}>
                      {tl("Choose a subject and date, then load the roster.")} </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "tabulation" && (
          <section className="space-y-4">
            <div className="flex gap-2 print:hidden">
              <Button onClick={loadSheet} disabled={busy}>
                {tl("Load tabulation sheet")} </Button>
              {sheet && (
                <Button variant="outline" onClick={() => window.print()}>
                  {tl("Print sheet")} </Button>
              )}
            </div>
            {sheet && (
              <>
                <p className="text-sm text-gray-600">
                  {sheet.exam_term.name} · {sheet.class_name}
                  {sheet.section ? ` ${sheet.section}` : ""} ·{" "}
                  {sheet.summary.total_students}{' '}{tl("students · Pass")}{" "}
                  {sheet.summary.pass_count}{' '}{tl("· Fail")}{' '}{sheet.summary.fail_count}
                  {sheet.summary.average_percentage != null &&
                    tlf("· Average {0}%", sheet.summary.average_percentage)}
                </p>
                <div className="overflow-x-auto border rounded bg-white">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left border-b">
                      <th className="p-3">{tl("Pos.")}</th>
                      <th className="p-3">{tl("Student")}</th>
                      {sheet.subjects.map((s: any) => (
                        <th key={s.id} className="p-3">
                          {s.name} ({s.total_marks})
                        </th>
                      ))}
                      <th className="p-3">{tl("Total")}</th>
                      <th className="p-3">%</th>
                      <th className="p-3">{tl("Grade")}</th>
                      <th className="p-3">{tl("Result")}</th>
                    </tr></thead>
                    <tbody>
                      {sheet.students.map((row: any) => (
                        <tr key={row.id} className="border-b">
                          <td className="p-3">{row.position}</td>
                          <td className="p-3 font-medium">
                            {row.full_name}
                            <div className="text-gray-500 font-normal">
                              {row.student_id}
                            </div>
                          </td>
                          {row.subjects.map((s: any) => (
                            <td key={s.subject_id}
                              className={
                                "p-3 " + (s.passed ? "" : "text-red-700")
                              }>
                              {s.is_absent ? tl("Absent")
                                : s.marks_obtained == null ? "—"
                                : s.marks_obtained}
                            </td>
                          ))}
                          <td className="p-3">
                            {row.obtained_marks} / {row.total_marks}
                          </td>
                          <td className="p-3">{row.percentage}%</td>
                          <td className="p-3">{row.grade}</td>
                          <td className="p-3">{tl(String(row.result ?? ""))}</td>
                        </tr>
                      ))}
                      {!sheet.students.length && (
                        <tr><td className="p-4"
                          colSpan={6 + sheet.subjects.length}>
                          {tl("No students / marks for this class and term yet.")} </td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {tab === "merit" && (
          <section className="space-y-4">
            <div className="flex flex-wrap gap-3 items-end print:hidden">
              <label className="text-sm">{tl("Top")} <input type="number" min={1} max={500} className={inputCls}
                  value={meritLimit}
                  onChange={(e) => setMeritLimit(
                    Math.max(1, Number(e.target.value) || 10))} />
              </label>
              <label className="text-sm flex items-center gap-2 min-h-[44px]">
                <input type="checkbox" checked={passOnly}
                  onChange={(e) => setPassOnly(e.target.checked)} />
                {tl("Pass students only")} </label>
              <Button onClick={loadMerit} disabled={busy}>
                {tl("Load merit list")} </Button>
              {merit && (
                <Button variant="outline" onClick={() => window.print()}>
                  {tl("Print list")} </Button>
              )}
            </div>
            {merit && (
              <div className="overflow-x-auto border rounded bg-white">
                <table className="w-full text-sm">
                  <thead><tr className="text-left border-b">
                    <th className="p-3">{tl("Position")}</th>
                    <th className="p-3">{tl("Student")}</th>
                    <th className="p-3">{tl("Marks")}</th>
                    <th className="p-3">%</th>
                    <th className="p-3">{tl("Grade")}</th>
                    <th className="p-3">{tl("Result")}</th>
                  </tr></thead>
                  <tbody>
                    {merit.merit.map((row: any) => (
                      <tr key={row.id} className="border-b">
                        <td className="p-3 font-semibold">{row.position}</td>
                        <td className="p-3 font-medium">{row.full_name}
                          <div className="text-gray-500 font-normal">
                            {row.student_id}
                          </div>
                        </td>
                        <td className="p-3">
                          {row.obtained_marks} / {row.total_marks}
                        </td>
                        <td className="p-3">{row.percentage}%</td>
                        <td className="p-3">{row.grade}</td>
                        <td className="p-3">{tl(String(row.result ?? ""))}</td>
                      </tr>
                    ))}
                    {!merit.merit.length && (
                      <tr><td className="p-4" colSpan={6}>
                        {tl("No merit entries yet — enter marks on the Exams page.")} </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
